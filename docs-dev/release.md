# Make a release

How to turn the current `main` into a GitHub release and a Zenodo DOI. The commands
use `0.1.0`. For a later release, replace it everywhere.

## Version numbers

The git tag, such as `v0.1.0`, is the release version. Nothing in the code has to
change to match it. `algorithm_version` in saved results is separate: it describes the
analysis method, not the release.

## Once: connect Zenodo

Do this **before** the first release. Zenodo archives releases made after it is
switched on.

1. Log in to [zenodo.org](https://zenodo.org/) with GitHub.
2. Open [Zenodo's GitHub settings](https://zenodo.org/account/settings/github/) and
   switch on `mapmanager/neuromorpho-viewer`. If it is not listed, sync the list, then
   check that the `mapmanager` organization on GitHub allows Zenodo.

Run every command below from the root of this repository, with
`mapmanager-web-components` cloned beside it.

## 1. Update the changelog and check the code

In `CHANGELOG.md`, rename **Unreleased** to the new version and date, such as
`## 0.1.0 (2026-12-27)`, and add a new empty **Unreleased** section above it. Commit and
push.

Both repositories should be on `main`, up to date and with nothing uncommitted:

```bash
git fetch && git status -sb
git -C ../mapmanager-web-components fetch && git -C ../mapmanager-web-components status -sb
```

The newest run on `main` should have passed:

```bash
gh run list --branch main --limit 1
```

Zenodo takes the title, author and license from `CITATION.cff`, so check it is valid:

```bash
uvx cffconvert --validate -i CITATION.cff
```

## 2. Build site.zip

GitHub adds the source code to a release by itself. `site.zip` adds the built website:
the viewer, plots, docs and example cells.

```bash
(cd ../mapmanager-web-components && npm ci && npm run build:element --workspace @mapmanager/nicepool)
npm ci
VITE_BASE=/neuromorpho-viewer/ npm run build
uvx --with-requirements requirements-docs.txt mkdocs build --strict
rm -rf tmp/release && mkdir -p tmp/release
cp -R dist tmp/release/neuromorpho-viewer
(cd tmp/release && zip -qr site.zip neuromorpho-viewer -x '*.DS_Store')
```

To try it, run this, open `http://127.0.0.1:8765/neuromorpho-viewer/`, and load the
example. Press Ctrl+C to stop.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory tmp/release
```

## 3. Make a draft release on GitHub

The release notes are this version's part of `CHANGELOG.md`. The plots come from NicePool
in `mapmanager-web-components`, so the notes also record the commit that was used:

```bash
awk '/^## /{on = index($0, "## 0.1.0 ") == 1; next} on' CHANGELOG.md > tmp/release/notes.md
cat >> tmp/release/notes.md <<END

Built with mapmanager-web-components commit $(git -C ../mapmanager-web-components rev-parse HEAD).

site.zip is the built website. Unzip it, run "python3 -m http.server" in the folder that contains neuromorpho-viewer, and open http://localhost:8000/neuromorpho-viewer/.
END
cat tmp/release/notes.md
```

Check the notes it prints, then make the draft:

```bash
gh release create v0.1.0 tmp/release/site.zip --draft \
  --repo mapmanager/neuromorpho-viewer \
  --target "$(git rev-parse HEAD)" \
  --title "v0.1.0" \
  --notes-file tmp/release/notes.md
```

A draft is private, and does not reach Zenodo. Open it on the
[releases page](https://github.com/mapmanager/neuromorpho-viewer/releases) to check it.

## 4. Publish

Press **Publish release** on the draft. This creates the tag, and Zenodo then archives
the source code and creates a DOI. Treat this step as permanent: to correct a mistake,
make a new release.

`site.zip` stays on GitHub. Zenodo archives the source code only.

## 5. Check Zenodo

Reload [Zenodo's GitHub settings](https://zenodo.org/account/settings/github/) after a
few minutes and open the new record. Check the title, author, ORCID, license and
version. If the release failed, that page shows the error.

## 6. First release only: add the DOI

Zenodo gives two DOIs: one for this version, and one for **all versions**, which always
leads to the newest. Use the all-versions DOI, so it never needs updating:

- `CITATION.cff`: add `doi: 10.5281/zenodo.NNNNNNN`
- `README.md` and `docs/index.md`: add it where they explain how to cite the software

Commit and push. The archived `v0.1.0` will not contain its own DOI, which is normal.
