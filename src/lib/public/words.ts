/**
 * Splits text so that hyphenated words ("AI-powered") are pieces of their own. Those are rendered
 * without wrapping; the spaces between words still wrap.
 */
export function splitHyphenated(text: string): string[] {
  return text.split(/(\S*-\S*)/);
}
