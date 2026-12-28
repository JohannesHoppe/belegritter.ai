import { Component, input } from '@angular/core';

/** Steht bei jedem Anbieter aus dem Internet, bei der Auswahl und solange er gewählt ist. */
@Component({
  selector: 'app-contract-hint',
  template: `
    <p data-testid="assistant-contract">
      Bitte schließe dort einen
      <a [href]="url()" target="_blank" rel="noopener noreferrer"
        >Vertrag zur Auftragsverarbeitung (AVV)</a
      >
      ab, falls noch nicht geschehen.
    </p>
  `,
})
export class ContractHint {
  readonly url = input.required<string>();
}
