/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { bootstrapApplication } from "@angular/platform-browser";
import { config } from "./config";
import { SignUp } from "./sign-up";

bootstrapApplication(SignUp, config).catch((error: unknown) => console.error(error));
