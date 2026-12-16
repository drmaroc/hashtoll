/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";
import { serverConfig } from "./config.server";
import { SignUp } from "./sign-up";

export default (context: BootstrapContext) => bootstrapApplication(SignUp, serverConfig, context);
