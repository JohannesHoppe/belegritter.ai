import { Component, input } from '@angular/core';

/** Steht bei jedem Anbieter aus dem Internet, bei der Auswahl und solange er gewählt ist. */
@Component({
  selector: 'app-contract-hint',
  template: `
    <p data-testid="assistant-contract">
      Bitte schließe mit {{ company() }} einen
      <a [href]="url()" target="_blank" rel="noopener noreferrer"
        >Vertrag zur Auftragsverarbeitung (AVV)</a
      >
      ab, falls noch nicht geschehen.
    </p>
  `,
})
export class ContractHint {
  readonly company = input.required<string>();
  readonly url = input.required<string>();
}
