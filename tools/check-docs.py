"""Check repository-relative Markdown files, image references and heading anchors."""
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

count = 0
errors = []
paths = [Path("README.md"), Path("CHANGELOG.md"), Path("deploy/README.md"), *Path("docs").rglob("*.md")]
for path in paths:
    for link in re.findall(r'\]\(([^)]+)\)', path.read_text()):
        url = urlsplit(link)
        if url.scheme:
            continue
        count += 1
        target = path.parent / unquote(url.path) if url.path else path
        if not target.exists():
            errors.append(f"{path} missing {link}")
        elif url.fragment:
            titles = re.findall(r"^#+ (.+)$", target.read_text(), re.M)
            if unquote(url.fragment) not in {re.sub(r"[^\w -]", "", t.lower()).replace(" ", "-") for t in titles}:
                errors.append(f"{path} missing anchor {link}")
print(f"Checked {count} relative links in {len(paths)} files")
if errors:
    sys.exit("\n".join(errors))
