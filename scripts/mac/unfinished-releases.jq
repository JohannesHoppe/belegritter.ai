# The releases that have no Belegritter.dmg yet, newest first, from one page of GitHub's
# release list (which is newest first). Releases are tagged v<version> and are never
# pre-releases. mac-release.yml reads every page.
.[]
| select((.draft | not) and (.prerelease | not) and (.tag_name | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$")))
| select(any(.assets[]?; .name == "Belegritter.dmg") | not)
| .tag_name
