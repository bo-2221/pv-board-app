// Mac: App ad-hoc signieren – mit fester „designated requirement“ (nur die App-ID).
// So erkennt macOS die App über Updates hinweg als dieselbe wieder (wichtig für die Erlaubnis „Lokales Netzwerk“).
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const appPath = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  const id = ctx.packager.appInfo.id;
  const run = args => { console.log('codesign ' + args.join(' ')); return execFileSync('codesign', args, { stdio: 'inherit' }); };
  run(['--force', '--deep', '--sign', '-', appPath]);                                   // alle inneren Teile
  run(['--force', '--sign', '-', '--requirements', `=designated => identifier "${id}"`, appPath]);   // die App selbst mit fester Kennung
  run(['--verify', '--deep', '--strict', '--verbose=2', appPath]);
  run(['-d', '-r-', appPath]);
};
