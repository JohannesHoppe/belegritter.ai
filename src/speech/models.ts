import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ModelFile } from '../documents/ocr/models.ts';

const from = (name: string, sha256: string, file = name.split('/').at(-1)!): ModelFile =>
  ({ url: `https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/${name}`, sha256, file });

/** Cohere Transcribe 2.0 Nano (Apache-2.0), zusammen rund 550 MB. Die Gewichte heißen auf der Platte so, wie das Modell sie anspricht. */
export const speechModels = {
  tokens: from('tokenizer.json', 'e1d0e811976d86979b8d4320d26b52c626b45588b1d9bb39846613bdb054fee5', 'sprache-tokenizer.json'),
  encoder: from('onnx/encoder_model_q4.onnx', '785079b9d128be0c60875457f9d532d54a3877f9872a508618951c5806341030'),
  encoderData: from('onnx/encoder_model_q4.onnx_data', '455bd3e0856f847048a851f46bdbd1ae1b4e270ba2b1f0e9268bfc94a5e4cfaa'),
  decoder: from('onnx/decoder_model_merged_q4.onnx', '4cfefda868de8c21a6dc61f1b02866fa9a6a2a6adc665f3fa2ed7d7d4aae2a87'),
  decoderData: from('onnx/decoder_model_merged_q4.onnx_data', 'f16753ba8f7be5743b85430768d2f956aee6cf88bd16ca858e2234488a385a67'),
};
export const speechBytes = 1_816_684 + 963_817 + 423_022_036 + 231_730 + 119_590_912;

export const hasSpeech = (directory: string): boolean => Object.values(speechModels).every(({ file }) => existsSync(join(directory, file)));
