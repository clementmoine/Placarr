import time
import warnings
from http import HTTPStatus
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from invisible_playwright.async_api import Error as PlaywrightError
from invisible_playwright.async_api import TimeoutError as PlaywrightTimeoutError

from src.challenge import challenge_present, solve_challenge
from src.content import build_response_content, download_images_via_browser
from src.models import (
    HealthcheckResponse,
    LinkRequest,
    LinkResponse,
    Solution,
)
from src.utils import (
    BrowserDepClass,
    TimeoutTimer,
    get_browser,
    logger,
    remaining_ms,
)

warnings.filterwarnings("ignore", category=SyntaxWarning)


router = APIRouter()

# Cookies d'un site gardés d'une requête à l'autre (cf_clearance, Anubis…).
# Byparr lance un navigateur neuf par requête : sans eux, chaque page d'un
# site protégé repasse le challenge (≈ 5 s). Même binaire, même User-Agent,
# même IP de sortie : la clearance reste valable ; si le site la refuse, le
# challenge est simplement résolu comme avant. Rien n'est propre à un site.
_SITE_COOKIE_TTL_S = 20 * 60
_site_cookies: dict[str, tuple[float, list]] = {}


def _site_key(url: str) -> str:
    return (urlsplit(url).hostname or "").lower()


async def _restore_site_cookies(dep: "BrowserDepClass", url: str) -> bool:
    key = _site_key(url)
    entry = _site_cookies.get(key)
    if not entry:
        return False
    saved_at, cookies = entry
    if time.monotonic() - saved_at > _SITE_COOKIE_TTL_S:
        _site_cookies.pop(key, None)
        return False
    try:
        await dep.context.add_cookies(cookies)
    except PlaywrightError as e:
        logger.warning("Could not restore saved cookies for %s: %s", key, e)
        _site_cookies.pop(key, None)
        return False
    return True


_COOKIE_FIELDS = ("name", "value", "domain", "path", "expires", "httpOnly", "secure")


def _settable_cookie(cookie: dict) -> dict:
    """Champs qu'`add_cookies` accepte (Camoufox rend aussi `size`, `session`)."""
    settable = {field: cookie[field] for field in _COOKIE_FIELDS if field in cookie}
    same_site = cookie.get("sameSite")
    # Firefox refuse SameSite=None sans Secure : Lax est sa valeur par défaut.
    if same_site in ("Strict", "Lax") or (same_site == "None" and cookie.get("secure")):
        settable["sameSite"] = same_site
    return settable


def _remember_site_cookies(url: str, cookies: list) -> None:
    key = _site_key(url)
    if key and cookies:
        _site_cookies[key] = (
            time.monotonic(),
            [_settable_cookie(cookie) for cookie in cookies],
        )

BrowserDep = Annotated[BrowserDepClass, Depends(get_browser)]


@router.get("/", include_in_schema=False)
def read_root():
    """Redirect to /docs."""
    logger.debug("Redirecting to /docs")
    return RedirectResponse(url="/docs", status_code=301)


@router.get("/health")
async def health_check(sb: BrowserDep):
    """Health check endpoint."""
    health_check_request = await read_item(
        LinkRequest.model_construct(url="https://google.com"),
        sb,
    )

    if health_check_request.solution.status != HTTPStatus.OK:
        raise HTTPException(
            status_code=500,
            detail="Health check failed",
        )

    return HealthcheckResponse(user_agent=health_check_request.solution.user_agent)


@router.post("/v1")
async def read_item(request: LinkRequest, dep: BrowserDep) -> LinkResponse:
    """Handle POST requests."""
    start_time = int(time.time() * 1000)

    # FlareSolverr session API — Byparr uses a fresh context per request.
    if request.cmd.startswith("sessions."):
        return LinkResponse(
            message="Session commands are no-ops under Byparr",
            solution=Solution(url=request.url or "https://localhost/", status=HTTPStatus.OK),
            start_timestamp=start_time,
        )

    timer = TimeoutTimer(duration=request.max_timeout)
    request.url = request.url.replace('"', "").strip()

    await setup_routes(request, dep)

    try:
        page_request = await _navigate_and_solve(dep, request, timer)
    except (TimeoutError, PlaywrightTimeoutError) as e:
        logger.error("Timed out while loading the page or solving the challenge")
        raise HTTPException(
            status_code=408,
            detail="Timed out while loading the page or solving the challenge",
        ) from e
    except PlaywrightError as e:
        logger.error("Could not reach the target: %s", e)
        raise HTTPException(
            status_code=502,
            detail=f"Could not reach the target: {e}",
        ) from e

    cookie_urls = [request.url]
    if dep.page.url and dep.page.url not in cookie_urls:
        cookie_urls.append(dep.page.url)
    cookies = await dep.context.cookies(cookie_urls)
    content_type, response_content = await build_response_content(
        dep.page,
        request,
        page_request,
    )

    downloads = None
    message = "Success"
    if request.download:
        downloads = await download_images_via_browser(dep.page, request)
        if downloads:
            message = f"Successfully downloaded {len(downloads)} images!"
            logger.info(message)
        else:
            message = "No Images Downloaded!"
            logger.error(message)

    user_agent = (
        page_request.request.headers.get("user-agent") or "" if page_request else ""
    )

    return LinkResponse(
        message=message,
        solution=Solution(
            user_agent=user_agent,
            url=dep.page.url,
            status=HTTPStatus.OK,
            cookies=cookies,
            headers=page_request.headers if page_request else {},
            response=response_content,
            content_type=content_type,
            download=downloads,
        ),
        start_timestamp=start_time,
    )


async def setup_routes(request: LinkRequest, dep: BrowserDep) -> None:
    """Install request routes for media blocking."""
    if request.block_media:

        async def block_media_route(route) -> None:
            if route.request.resource_type in ("image", "media", "font"):
                await route.abort()
            else:
                await route.continue_()

        await dep.page.route("**/*", block_media_route)


async def _navigate_and_solve(
    dep: BrowserDep,
    request: LinkRequest,
    timer: TimeoutTimer,
) -> object:
    """Navigate to the URL, solve a challenge if one is up, then wait for network idle."""
    restored = await _restore_site_cookies(dep, request.url)
    page_request = await dep.page.goto(request.url, timeout=remaining_ms(timer))
    await dep.page.wait_for_load_state(
        state="domcontentloaded", timeout=remaining_ms(timer)
    )

    if await challenge_present(dep.page):
        if restored:
            logger.info("Saved site cookies refused, solving the challenge again")
        await solve_challenge(dep.page, timer)
    elif restored:
        logger.info("Challenge skipped with saved site cookies")
    await _wait_for_networkidle(dep, timer)
    _remember_site_cookies(
        request.url, await dep.context.cookies([request.url, dep.page.url])
    )
    return page_request


async def _wait_for_networkidle(dep: BrowserDep, timer: TimeoutTimer) -> None:
    """Wait for network idle, tolerating post-DOM-load stalls."""
    try:
        await dep.page.wait_for_load_state("networkidle", timeout=remaining_ms(timer))
    except PlaywrightTimeoutError:
        logger.info(
            "networkidle timed out after domcontentloaded; continuing with loaded page"
        )
