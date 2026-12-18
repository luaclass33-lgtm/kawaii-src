import { useEffect, useState } from "react";
import { useRouter } from "next/router";

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const readJson = async response => {
  try {
    return await response.json();
  } catch {
    throw new Error(`The game service returned an invalid response (HTTP ${response.status}).`);
  }
};

const Play = () => {
  const router = useRouter();
  const [message, setMessage] = useState("Preparing your game...");

  useEffect(() => {
    if (!router.isReady) return undefined;

    const placeId = Array.isArray(router.query.placeId)
      ? router.query.placeId[0]
      : router.query.placeId;
    if (!/^\d+$/.test(placeId || "")) {
      setMessage("The place ID is invalid.");
      return undefined;
    }

    let cancelled = false;
    const play = async () => {
      const returnUrl = `${window.location.pathname}${window.location.search}`;
      const joinResponse = await fetch(
        `/game/get-join-script?placeId=${encodeURIComponent(placeId)}`,
        { credentials: "same-origin", cache: "no-store" }
      );
      if (joinResponse.status === 401 ||
        (joinResponse.redirected && new URL(joinResponse.url).pathname.toLowerCase().includes("/login"))) {
        window.location.assign(`/Login?returnUrl=${encodeURIComponent(returnUrl)}`);
        return;
      }

      const joinData = await readJson(joinResponse);
      if (!joinResponse.ok) {
        throw new Error(joinData.message || "Could not prepare the game.");
      }
      const ticket = new URL(joinData.joinScriptUrl, window.location.origin)
        .searchParams.get("ticket");
      if (!ticket) {
        throw new Error("The game service returned an invalid join ticket.");
      }

      for (let attempt = 0; attempt < 90 && !cancelled; attempt += 1) {
        setMessage(attempt === 0 ? "Starting game server..." : "Waiting for the game server...");
        const launcherResponse = await fetch(
          `/placelauncher.ashx?ticket=${encodeURIComponent(ticket)}`,
          { credentials: "same-origin", cache: "no-store" }
        );
        if (launcherResponse.status === 401 ||
          (launcherResponse.redirected && new URL(launcherResponse.url).pathname.toLowerCase().includes("/login"))) {
          window.location.assign(`/Login?returnUrl=${encodeURIComponent(returnUrl)}`);
          return;
        }

        const launcherData = await readJson(launcherResponse);
        if (!launcherResponse.ok) {
          throw new Error(launcherData.message || "The game server could not be started.");
        }
        if (launcherData.joinScriptUrl) {
          const joinUrl = new URL(launcherData.joinScriptUrl, window.location.origin);
          joinUrl.searchParams.set("webClient", "true");

          const runtimeUrl = new URL("/runtime", window.location.origin);
          runtimeUrl.searchParams.set("apptype", "player");
          runtimeUrl.searchParams.set("embedded", "1");
          runtimeUrl.searchParams.set("joinScriptUrl", `${joinUrl.pathname}${joinUrl.search}`);
          window.location.replace(runtimeUrl.href);
          return;
        }

        await wait(2000);
      }

      if (!cancelled) {
        throw new Error("The game server did not become ready in time. Please try again.");
      }
    };

    play().catch(error => {
      if (!cancelled) setMessage(error.message || "Could not start the game.");
    });

    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.placeId]);

  return (
    <main className="container mt-5">
      <div className="card card-body">
        <h1 className="h4">Joining Kawaii</h1>
        <p className="mb-0" role="status">{message}</p>
        <a className="mt-3" href="/">Return to Kawaii</a>
      </div>
    </main>
  );
};

export default Play;
