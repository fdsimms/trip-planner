// The whole site at its real address, for the app in a simulator: phone/check/run.sh sends that address to this Mac. In front of the server that people use
// (server/src/index.ts), because the app only keeps a trip for when there's no signal when it's at that address, over https. Stopping this is losing the signal.
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

const [, , folder, port] = process.argv;
https.createServer({ key: readFileSync(`${folder}/site.key`), cert: readFileSync(`${folder}/site.pem`) }, (req, res) => {
  const on = http.request({ host: "127.0.0.1", port, method: req.method, path: req.url, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  on.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(on);
}).listen(443, () => console.log("The site is up"));
