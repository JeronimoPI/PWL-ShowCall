import os

# Repository root, so the suites run from any checkout (CI runners, other machines), not only /app.
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
