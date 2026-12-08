import { templateConformance } from "@pal-lang/sdk/testing";
import spec from "../../src/tpl-engine/index.js";

// It reads regions only: the region cases run on Vue templates in `conformance/tpl-engine/`, the template-file cases skip.
templateConformance(spec, { sources: new URL("../../../conformance/tpl-engine/", import.meta.url), extension: ".html", hosts: {} });
