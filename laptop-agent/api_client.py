"""Tiny HTTP client using only the standard library."""
import json
import urllib.error
import urllib.request


class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


class Client:
    def __init__(self, server, token):
        self.server, self.token = server.rstrip("/"), token

    def _req(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f"{self.server}/api{path}", data=data, method=method,
                                     headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.token}"})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.load(r)["data"]
        except urllib.error.HTTPError as e:
            try:
                err = json.load(e)["error"]
            except Exception:
                err = {"code": "HTTP", "message": str(e)}
            raise ApiError(e.code, err.get("code"), err.get("message"))

    def heartbeat(self, version): return self._req("POST", "/agent/heartbeat", {"agent_version": version})
    def send_location(self, loc, recorded_at, version): return self._req("POST", "/agent/location", {**loc, "recorded_at": recorded_at, "agent_version": version})
    def commands(self): return self._req("GET", "/agent/commands")
    def command_status(self, cid, status, error=None):
        body = {"status": status}
        if error: body["error"] = error[:290]
        return self._req("POST", f"/agent/commands/{cid}/status", body)
    def diagnostics(self, payload): return self._req("POST", "/agent/diagnostics", payload)
    def ble_identifier(self): return self._req("GET", "/agent/ble-identifier")
