/** In manchen Firmen führt der Weg ins Netz nur über einen Proxy. Der Browser kennt ihn vom Betriebssystem, Node nicht. Darum sagt ihn die Desktop-Hülle an. */
import { setGlobalProxyFromEnv } from 'node:http';

/** Der eigene Rechner und das eigene Netz, etwa ein lokales Modell auf einem anderen Rechner im Büro. Dorthin führt kein Proxy. */
const near = 'localhost,127.0.0.1,::1,.local,10.0.0.0-10.255.255.255,172.16.0.0-172.31.255.255,192.168.0.0-192.168.255.255';

let direct: (() => void) | undefined;

/** Gilt sofort für alle neuen Verbindungen. Leer heißt: ohne Umweg. */
export function useProxy(address: string): void {
  direct?.();
  direct = address ? setGlobalProxyFromEnv({ HTTPS_PROXY: address, HTTP_PROXY: address, NO_PROXY: near }) : undefined;
}
