import type { Business } from '../../src/practice/business.ts';
import { electrician } from '../../src/practice/story.ts';
import { bakery } from './baeckerei.ts';
import { snackBar } from './imbiss.ts';
import { itService } from './itdienst.ts';
import { shopkeeper } from './laden.ts';
import { painter } from './maler.ts';
import { salon } from './salon.ts';
import { joiner } from './tischler.ts';
import { yoga } from './yoga.ts';

/** Die Betriebe der Personas (docs/personas.md). */
export const businesses: Readonly<Record<string, Business>> = { elektro: electrician, maler: painter, baeckerei: bakery, laden: shopkeeper, imbiss: snackBar, itdienst: itService, salon, yoga, tischler: joiner };
