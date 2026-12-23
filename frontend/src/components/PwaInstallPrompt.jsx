import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

export default function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setDismissed(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isIos && !isStandalone) setIosHelp(true);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  if (dismissed || (!installEvent && !iosHelp)) return null;

  return (
    <aside className="pwa-install" role="region" aria-label="Install LaptopGuard">
      <div className="pwa-install-copy">
        <strong>Install LaptopGuard</strong>
        <span>{iosHelp && !installEvent ? 'On iPhone or iPad, tap Share, then Add to Home Screen.' : 'Add the app to your home screen for quick access.'}</span>
      </div>
      {installEvent ? (
        <button className="btn btn-primary btn-sm" type="button" onClick={install}><Download size={16} /> Install</button>
      ) : null}
      <button className="pwa-dismiss" type="button" aria-label="Dismiss install message" onClick={() => setDismissed(true)}><X size={17} /></button>
    </aside>
  );
}
