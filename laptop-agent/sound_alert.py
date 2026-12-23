"""Plays a loud alert in a background thread.
PLAYING is confirmed to the server only after audio has really started (start() returns True)."""
import shutil
import subprocess
import sys
import threading
import time

MAX_SECONDS = 120


def audio_status():
    """{"available": True|False|None, "detail": str}; None means unknown (caller should still try)."""
    from diagnostics import collect_audio
    return collect_audio()


def _player_cmd():
    if sys.platform == "darwin" and shutil.which("afplay"):
        return ["afplay", "/System/Library/Sounds/Sosumi.aiff"]
    for exe, arg in (("paplay", "/usr/share/sounds/freedesktop/stereo/alarm-clock-elapsed.oga"),
                     ("aplay", "/usr/share/sounds/alsa/Front_Center.wav")):
        if shutil.which(exe):
            return [exe, arg]
    return None


class SoundAlert:
    def __init__(self):
        self._stop = threading.Event()
        self._thread = None
        self.error = None

    @property
    def playing(self):
        return self._thread is not None and self._thread.is_alive() and self.error is None

    def start(self):
        if self.playing:
            return True
        self._stop.clear()
        self.error = None
        started = threading.Event()
        self._thread = threading.Thread(target=self._run, args=(started,), daemon=True)
        self._thread.start()
        started.wait(5)
        return started.is_set() and self.error is None

    def stop(self):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=4)

    def _run(self, started):
        end = time.time() + MAX_SECONDS
        try:
            if sys.platform == "win32":
                import winsound
                first = True
                while not self._stop.is_set() and time.time() < end:
                    winsound.Beep(1200, 350)   # raises RuntimeError if no audio device
                    if first:
                        started.set(); first = False
                    winsound.Beep(900, 350)
            else:
                cmd = _player_cmd()
                if not cmd:
                    raise RuntimeError("No audio player found (install pulseaudio-utils/alsa-utils)")
                first = True
                while not self._stop.is_set() and time.time() < end:
                    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    time.sleep(0.4)
                    if p.poll() not in (None, 0):
                        raise RuntimeError("Audio player failed to start")
                    if first:
                        started.set(); first = False
                    while p.poll() is None and not self._stop.is_set():
                        time.sleep(0.1)
                    if self._stop.is_set() and p.poll() is None:
                        p.terminate()
        except Exception as e:
            self.error = str(e)
            started.set()
