/** Die Modelle, die bei OpenRouter zur Wahl stehen, das vorausgewählte zuerst. Ohne Pakete, denn `scripts/checkFreeAi.ts` liest sie stündlich auf GitHub. */
export const openRouterModels = {
  free: 'nvidia/nemotron-3.5-super-vl:free',
  /** Kostenlose Modelle sind oft überlaufen. Dann nimmt OpenRouter das nächste aus dieser Liste. Mit dem gewählten zusammen dürfen es höchstens drei sein. */
  instead: ['prime-intellect/intellect-4:free', 'z-ai/glm-5.3:free'],
  paid: { sol: 'openai/gpt-6.2-sol', mistral: 'mistralai/mistral-large-4-0', luna: 'openai/gpt-6-luna' },
} as const;
