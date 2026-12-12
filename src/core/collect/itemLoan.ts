/**
 * @deprecated Personal loan note — absorbed by {@link ./itemAbsence}.
 * Re-exports kept so existing UI imports keep compiling until the absence modal ships.
 */
export {
  isItemOnLoan,
  absenceSinceInputValue,
  normalizeItemLoanInput,
} from "./itemAbsence";
