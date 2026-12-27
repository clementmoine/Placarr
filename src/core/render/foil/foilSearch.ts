import { searchableText } from "@/lib/text/fold";

/** « Energy cosmos » trouve `EnergyCosmos` : les espaces ne comptent pas. */
const searchKey = (value: string) => searchableText(value).replaceAll(" ", "");

/** Foils dont le nom, ou un autre nom connu, contient le texte cherché. */
export function foilsMatching(
  names: readonly string[],
  aliasesOf: (name: string) => readonly { name: string }[],
  query: string,
): string[] {
  const wanted = searchKey(query);
  return names.filter((name) =>
    [name, ...aliasesOf(name).map((alias) => alias.name)].some((label) =>
      searchKey(label).includes(wanted),
    ),
  );
}
