/**
 * 一串用“·”隔开的短语：每段不拆开，“·”跟着后一段走；换行时行首那个被裁掉（style.css 的 .dots），
 * 行尾、行首都不会剩一个孤零零的点。传进来的每段是已经转义好的 HTML。
 * 以全角的引号、括号收尾的段，字自己右边就空着半个字，加类 half 少留半个字，点才在正中。
 */
export const dots = (parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).map((x) => `<span${/[”’）》」】]$/.test(String(x).replace(/<[^>]*>/g, '').trim()) ? ' class="half"' : ''}>${x}</span>`).join(' ');
