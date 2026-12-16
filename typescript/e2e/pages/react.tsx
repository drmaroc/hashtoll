/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// A React form with the component. ?lang=ar gives Arabic labels, right to left.
import { Hashtoll, type HashtollLabels, type HashtollState } from "@drmaroc/hashtoll-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";

const ARABIC: HashtollLabels = {
  working: "جارٍ التحقق…",
  ready: "جاهز للإرسال.",
  failed: "تعذّر إتمام التحقق.",
  expired: "انتهت صلاحية التحقق، جارٍ التحقق من جديد…",
  retry: "إعادة المحاولة",
};
const arabic = new URLSearchParams(location.search).get("lang") === "ar";

function SignUp() {
  const [state, setState] = useState<HashtollState>("working");
  return (
    <form method="post" action="/sign-up">
      <input name="email" type="email" defaultValue="someone@example.org" required />
      <Hashtoll
        challengeUrl="/hashtoll/challenge"
        minimumTime={1500}
        onStateChange={setState}
        {...(arabic ? { labels: ARABIC, dir: "rtl" as const } : {})}
      />
      <button disabled={state !== "ready"}>Sign up</button>
    </form>
  );
}

createRoot(document.getElementById("root")!).render(<SignUp />);
