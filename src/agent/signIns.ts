import type { OpenPage, SignInOptions } from '../signIn/askInBrowser.ts';
import { isStale, knownIn, leaveChatGpt, renewChatGpt, signInToChatGpt, type KnownToOpenAi } from './chatGptSignIn.ts';
import { signInToOpenRouter } from './openRouterSignIn.ts';
import type { CloudId } from './providers.ts';

export interface SignIn {
  /** Zurück kommt der Zugang, der wie ein Schlüssel gespeichert wird. */
  enter: (open: OpenPage, options: SignInOptions & { known?: KnownToOpenAi | undefined }) => Promise<string>;
  /** Fehlt, wenn der Zugang nicht abläuft. */
  lasting?: { isStale: (key: string) => boolean; renew: (key: string) => Promise<string>; leave: (key: string) => Promise<void>; known: (key: string) => KnownToOpenAi };
}
/** Bei wem sich der Nutzer im Browser anmeldet, statt einen Schlüssel zu holen. */
export const signIns: Partial<Record<CloudId, SignIn>> = {
  chatgpt: { enter: signInToChatGpt, lasting: { isStale, renew: renewChatGpt, leave: leaveChatGpt, known: knownIn } },
  openrouter: { enter: signInToOpenRouter },
};
