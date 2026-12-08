import { frameworkConformance } from "@pal-lang/sdk/testing";
import spec from "../../src/framework/index.js";
// The template engine it needs, given as pal-cli gives it (the kit's `needs`): its `<template>` uses reach refs through it.
import engine from "../../src/tpl-engine/index.js";

frameworkConformance(spec, { sources: new URL("../../../conformance/", import.meta.url), languages: ["typescript"], needs: { "tpl-engine/vue": engine } });
