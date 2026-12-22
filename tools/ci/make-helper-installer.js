// CI only: writes the same one-click installer a Linux or Mac student downloads.
//   node tools/ci/make-helper-installer.js linux|mac <out.sh>
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..", "..", "extension", "install");
const { makeUnixInstaller } = require(path.join(root, "oneclick.js"));

const [os, out] = process.argv.slice(2);
const files = Object.fromEntries(["install.sh", "host.sh", "host.py", "selftest.py", "uninstall.sh"]
  .map((n) => [n, fs.readFileSync(path.join(root, n), "utf8")]));
fs.writeFileSync(out, makeUnixInstaller(files, "poiifhhhgcdkiidpdbjgldpaeofecilo", os === "mac"));
