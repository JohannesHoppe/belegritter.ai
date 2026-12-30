import { FetchBackend, HttpBackend, provideHttpClient } from '@angular/common/http';
import {
  ApplicationConfig,
  Injectable,
  inject,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import {
  RouterStateSnapshot,
  TitleStrategy,
  provideRouter,
  withNavigationErrorHandler,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { EVENT_SOURCE } from './data/api';
import { NewerVersion } from './phone/newer-version';
import { ON_PHONE } from './phone/on-phone';
import { PhoneBackend, phoneEvents } from './phone/phone-http';
import { PhoneLink } from './phone/phone-link';
import { provideUiIcons } from './ui/icons';

@Injectable()
class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(state: RouterStateSnapshot): void {
    const page = this.buildTitle(state);
    this.title.setTitle(page ? `${page} | belegritter.ai` : 'belegritter.ai');
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(
      routes,
      withViewTransitions({ skipInitialTransition: true }),
      withNavigationErrorHandler(({ url }) => void inject(NewerVersion).openPage(url)),
    ),
    { provide: TitleStrategy, useClass: PageTitle },
    provideUiIcons(),
    provideHttpClient(),
    // Auf dem Handy geht alles durch die verschlüsselte Leitung zum Rechner, am Rechner direkt an den eigenen Server.
    {
      provide: HttpBackend,
      useFactory: () => (inject(ON_PHONE) ? inject(PhoneBackend) : inject(FetchBackend)),
    },
    {
      provide: EVENT_SOURCE,
      useFactory: () => {
        const link = inject(PhoneLink);
        return inject(ON_PHONE)
          ? (url: string) => phoneEvents(link, url)
          : (url: string) => new EventSource(url);
      },
    },
  ],
};
