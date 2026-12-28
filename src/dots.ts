/**
 * 一串用“·”隔开的短语：每段不拆开，“·”跟着后一段走；换行时行首那个被裁掉（style.css 的 .dots），
 * 行尾、行首都不会剩一个孤零零的点。传进来的每段是已经转义好的 HTML。
 */
export const dots = (parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).map((x) => `<span>${x}</span>`).join(' ');
