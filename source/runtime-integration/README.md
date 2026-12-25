# Da Environment runtime

Research Preview · interface 0.3.0 · host API 0.1.35

Target {{SOURCE}}. The inventory digest is {{INVENTORY_SHA256}} and the candidate digest is {{CANDIDATE_SHA256}}. The build fills these values in the deployment copy.

From the source repository root, run `bash build-runtime.sh`. The script prints the path to the standalone deployment. From that directory, run `npm run smoke` to exercise the local example again. Run `npm test` there for the full test set, including the known intermittent workbook streaming case.

Read API.md for the client contract, NATIVE-WIRING.md for host requirements and DEPENDENCIES.md for compatibility limits. The example uses the same service contract as the client and keeps control of authority in the host.
