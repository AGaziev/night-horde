"""Separate future replication only. This is not a resume path for the 18c archive."""
import argparse
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from series import Session, git, require


class Replication(Session):
    def __init__(self, path, digest, playwright):
        super().__init__(path, digest, playwright)
        # Discard only the historical preflight offset of the original 18c execution.
        # Session.run restores the replication's own spent time on --resume.
        self.elapsed = 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--approved-manifest', required=True)
    parser.add_argument('--playwright', required=True, type=Path)
    parser.add_argument('--window', required=True, help='unique approved replication identifier')
    parser.add_argument('--resume', action='store_true')
    args = parser.parse_args()
    require(args.window.isalnum())
    os.umask(0o077)
    evidence = Path(git('rev-parse','--path-format=absolute','--git-common-dir'))/'codex-project-team/evidence'
    folder = evidence/('replication18c-'+args.window)
    require(not folder.is_symlink())
    session = Replication(folder, args.approved_manifest, args.playwright)
    return 0 if session.run(args.resume)=='COMPLETE' else 1


if __name__ == '__main__':
    sys.exit(main())
