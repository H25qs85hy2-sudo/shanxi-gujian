// 构件名里生僻字的读音：“四椽栿”出“椽 chuán　栿 fú”。字和出处在 data/readings.json。
import readings from '../../data/readings.json';

const CHARS: Record<string, { py: string }> = readings.chars;

/** 名字里要注音的字，按出现先后，不重复；没有就是空串 */
export function soundOf(name: string): string {
  return [...new Set(name)]
    .filter((c) => c in CHARS)
    .map((c) => `${c} ${CHARS[c].py}`)
    .join('\u3000');
}
