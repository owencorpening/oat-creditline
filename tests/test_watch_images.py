"""watch-images.py: license.txt keeps the Sheet's wording for a license the .meta.json calls unknown."""

import importlib.machinery
import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path

# The watcher imports watchdog at the top; the provenance writer doesn't need it.
for name in ('watchdog', 'watchdog.observers', 'watchdog.events'):
    sys.modules.setdefault(name, types.ModuleType(name))
sys.modules['watchdog.observers'].Observer = object
sys.modules['watchdog.events'].FileSystemEventHandler = object

SCRIPT = Path(__file__).resolve().parent.parent / 'watch-images.py'
loader = importlib.machinery.SourceFileLoader('watch_images', str(SCRIPT))
spec = importlib.util.spec_from_loader('watch_images', loader)
wi = importlib.util.module_from_spec(spec)
loader.exec_module(wi)


class WriteProvenance(unittest.TestCase):
    def write(self, meta):
        d = Path(tempfile.mkdtemp())
        wi.write_provenance(d, meta)
        return {p.name: p.read_text() for p in d.iterdir()}

    def test_unknown_license_is_written_as_the_sheet_says_it(self):
        files = self.write({'url': 'https://news.example/h', 'photographer': 'UNKNOWN', 'license': 'unknown',
                            'licenseReason': 'CreditLine reads a license only from …'})
        self.assertEqual(files, {'url.txt': 'https://news.example/h', 'license.txt': 'MANUAL CHECK REQUIRED'})

    def test_a_known_license_is_written_as_is(self):
        files = self.write({'url': 'https://unsplash.com/photos/a', 'photographer': 'Ann', 'license': 'Unsplash License'})
        self.assertEqual(files['license.txt'], 'Unsplash License')
        self.assertEqual(files['photographer.txt'], 'Ann')

    def test_an_older_meta_file_still_works(self):
        files = self.write({'url': 'https://news.example/h', 'license': 'MANUAL CHECK REQUIRED'})
        self.assertEqual(files['license.txt'], 'MANUAL CHECK REQUIRED')


if __name__ == '__main__':
    unittest.main()
