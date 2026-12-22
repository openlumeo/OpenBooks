const mode = process.env.FAKE_NATIVE_MODE ?? "not_ported";

if (mode === "not_ported") {
  console.log(JSON.stringify({ status: "not_ported", reason: "layout not ported" }));
  process.exit(5);
}
if (mode === "usage") {
  console.error("openbooks-verify: unknown option --model");
  process.exit(2);
}
if (mode === "refusal_without_evidence") {
  console.log(JSON.stringify({ status: "refused", data: null, error: { code: "PARSE_ERROR", message: "bad row" } }));
  process.exit(1);
}
if (mode === "garbage") {
  console.log("this is not json");
  process.exit(0);
}
process.exit(3);
