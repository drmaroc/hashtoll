/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from "node:child_process";

/** Whether the store tests run: they need Docker. In CI they always do, and fail without it. */
export const canRunContainers = process.env["CI"] !== undefined || dockerAnswers();

function dockerAnswers(): boolean {
  try {
    docker("version", "--format", "{{.Server.Version}}");
    return true;
  } catch {
    return false;
  }
}

function docker(...args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/**
 * Starts a container and waits until `connect` succeeds.
 *
 * @param image - from a registry that takes anonymous pulls without a limit CI would hit
 * @param port - the port the service listens on inside the container
 * @param connect - connects to the service on a local port; called again until it stops failing
 */
export async function startContainer<T>(
  image: string,
  port: number,
  environment: Record<string, string>,
  connect: (localPort: number) => Promise<T>,
): Promise<{ client: T; stop: () => void }> {
  const variables = Object.entries(environment).flatMap(([name, value]) => ["--env", `${name}=${value}`]);
  const id = docker("run", "--detach", "--rm", "--publish", `127.0.0.1::${port}`, ...variables, image);
  const stop = () => void docker("rm", "--force", "--volumes", id);
  try {
    const localPort = Number(docker("port", id, String(port)).split(":").at(-1));
    for (let attempt = 1; ; attempt++) {
      try {
        return { client: await connect(localPort), stop };
      } catch (error) {
        if (attempt === 120) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  } catch (error) {
    stop();
    throw error;
  }
}
