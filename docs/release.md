# Distribution, citation and Lab records

Download both ZIPs and [their manifest](../archive/SHA256SUMS.txt) into the same directory and run `shasum -a 256 --check SHA256SUMS.txt`. The source tree also includes both downloads. See [Mac reproduction](../mac/README.md) and the [browser experiment](capability.md). For the browser build, run `(cd dist && shasum -a 256 --check ../archive/Browser-files.sha256)` after rebuilding. The browser package retains its original notice in browser/NOTICE.md.

The [Lab manifest](../lab/records.json) pairs a capability with its implementation. Its commit points at the tested source before the manifest was added. Its release URL is a target until a matching entry appears in [GitHub Releases](https://github.com/DaAppliedAI/da-environment-preview/releases). The download branch alone does not establish a release, a DOI or a Lab listing.

## Prepare a version

1. Build and test a clean source checkout using [the build guide](build.md). Review publisher rights, dependencies, notices, the archive inventory and the private reporting route. Each editor keeps its own release and attribution.
2. Pin the tested source commit, release URL, entry point and observed result in the manifest. Commit the manifest separately. Check that `CITATION.cff` describes this version and credit.
3. Run `node --test browser/*.test.mjs lab/check.test.mjs` and `node lab/check.mjs`. For this version run `node lab/check.mjs --release DaAppliedAI/da-environment-preview v0.1.0-dev.1`. Check and preview the record using the [Lab CLI](https://daappliedai.org/docs/lab-cli).
4. [Enable the repository in Zenodo](https://help.zenodo.org/docs/vcs/enable-repository/) before publishing the GitHub Release. Point the release at the manifest commit and attach both downloads and the combined checksums. Verify the anonymous download against the checksum.
5. [Check the archive](https://help.zenodo.org/docs/vcs/archive-software/vcs-upload/) and compare its version, credit and source tag. Cite the version DOI for an exact build and the all-versions DOI for the project. Until a record is published, cite the source commit. Check the archived file inventory before describing which binaries it preserves.
6. Follow the [Lab handbook](https://daappliedai.org/docs/publish-software) for a separate submission. An interactive preview needs a reachable task, cleared artwork and the release link. The workflows in this repository validate the build and record locally in CI. They do not submit a listing.

Keep the artifact ID stable when correcting a record. Increase its revision and preserve the earlier evidence.

## Check the independent timestamp

The RFC 3161 timestamp covers the **Zenodo archive ZIP** for [this edition](https://doi.org/10.5281/zenodo.25675199). It was issued by [FreeTSA](https://www.freetsa.org/index_en.php) on 27 December 2026 at 03:52:04 UTC. It establishes that the timestamped digest existed by then. It makes no claim about authorship or the time development began.

The archive has SHA-256 `0f549e7a1e74142f5095dc1a95af28774eb712dd5f39ed361cc3584159e602a2`. GitHub's generated source ZIP has a different wrapper. After removing the top directory, all 187 files matched. The Mac and browser downloads also matched the two packages inside the deposit.

To check the timestamp, obtain the FreeTSA root certificate independently and verify it according to your trust policy. In a fresh directory with OpenSSL 3, run

```sh
curl -fSL 'https://zenodo.org/api/records/25675199/files/DaAppliedAI/da-environment-preview-v0.1.0-dev.1.zip/content' -o zenodo.zip
curl -fSL 'https://github.com/DaAppliedAI/da-environment-preview/releases/download/v0.1.0-dev.1/Zenodo-25675199.tsr' -o zenodo.tsr
curl -fSL https://freetsa.org/files/cacert.pem -o cacert.pem
openssl ts -verify -in zenodo.tsr -data zenodo.zip -CAfile cacert.pem
openssl ts -reply -in zenodo.tsr -text
```

The expected result is `Verification: OK`. This proof was added after the deposit so that the archived bytes and release tag stay unchanged.
