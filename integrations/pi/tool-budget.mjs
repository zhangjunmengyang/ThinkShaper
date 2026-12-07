// A per-reply UTF-8 limit independent of the provider's tokenizer.
export const toolReplyBytes = 1400
const encoder = new TextEncoder()
export const textBytes = (text) => encoder.encode(text).byteLength
