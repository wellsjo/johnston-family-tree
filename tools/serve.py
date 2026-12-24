"""Local dev server for the family tree: serves family-tree/ and lets the page save the
rendered forest backdrop back to family-tree/forest.jpg (the only path it will write)."""
import functools, http.server, os, sys

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'family-tree')

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if self.path != '/__save/forest.jpg':
            self.send_error(404); return
        size = int(self.headers.get('Content-Length', '0'))
        if not 0 < size < 8_000_000:
            self.send_error(413); return
        data = self.rfile.read(size)
        if data[:3] != b'\xff\xd8\xff':
            self.send_error(415); return
        with open(os.path.join(ROOT, 'forest.jpg'), 'wb') as f:
            f.write(data)
        self.send_response(200); self.send_header('Content-Type', 'text/plain'); self.end_headers()
        self.wfile.write(str(size).encode())

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=ROOT)).serve_forever()
