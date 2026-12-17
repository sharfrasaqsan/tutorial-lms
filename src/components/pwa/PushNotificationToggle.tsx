"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type PushSupportState = "checking" | "unsupported" | "unconfigured" | "ready";

export function PushNotificationToggle() {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

  const [supportState, setSupportState] = useState<PushSupportState>("checking");
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkPushState() {
      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window)
      ) {
        if (active) setSupportState("unsupported");
        return;
      }

      if (!vapidPublicKey) {
        if (active) setSupportState("unconfigured");
        return;
      }

      setPermission(Notification.permission);

      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const existingSub = registration
          ? await registration.pushManager.getSubscription()
          : null;
        if (active) {
          setIsSubscribed(Boolean(existingSub));
          setSupportState("ready");
        }
      } catch {
        if (active) {
          setSupportState("ready");
        }
      }
    }

    void checkPushState();
    return () => {
      active = false;
    };
  }, [vapidPublicKey]);

  async function handleEnable() {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);

    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);

      if (nextPermission !== "granted") {
        setErrorMessage(
          nextPermission === "denied"
            ? "Notifications are blocked in your browser settings. Allow them for this site and try again."
            : "Notification permission was dismissed.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        setErrorMessage(
          "Background service worker is only active in production builds. Install or open the production app to subscribe.",
        );
        return;
      }

      await navigator.serviceWorker.ready;

      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        }));

      const json = subscription.toJSON();
      const endpoint = json.endpoint;
      const p256dh = json.keys?.p256dh;
      const auth = json.keys?.auth;

      if (!endpoint || !p256dh || !auth) {
        setErrorMessage("Your browser returned an incomplete push subscription.");
        return;
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint,
          keys: { p256dh, auth },
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setErrorMessage(body?.error ?? "Could not save notification subscription.");
        return;
      }

      setIsSubscribed(true);
      setStatusMessage("Push alerts enabled for new notes and scheduled exams.");
    } catch {
      setErrorMessage("Could not enable push notifications. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDisable() {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;

      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }

      setIsSubscribed(false);
      setStatusMessage("Push alerts turned off on this device.");
    } catch {
      setErrorMessage("Could not turn off push notifications. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-ink">
            Push notifications
          </h2>
          <p className="mt-1 text-sm text-muted">
            Get instant alerts on this device when your teacher uploads new notes or
            schedules an exam.
          </p>
        </div>

        {supportState === "ready" ? (
          <Badge variant={isSubscribed ? "teal" : "neutral"}>
            {isSubscribed ? "Enabled" : "Off"}
          </Badge>
        ) : null}
      </div>

      {supportState === "checking" ? (
        <p className="mt-4 text-sm text-muted">Checking device support…</p>
      ) : null}

      {supportState === "unsupported" ? (
        <p className="mt-4 text-sm text-muted">
          This browser does not support Web Push notifications. On iPhone or iPad, add
          this app to your Home Screen first.
        </p>
      ) : null}

      {supportState === "unconfigured" ? (
        <p className="mt-4 text-sm text-muted">
          Push notifications are not configured by the college yet.
        </p>
      ) : null}

      {supportState === "ready" ? (
        <div className="mt-4 flex flex-col gap-3">
          {permission === "denied" && !isSubscribed ? (
            <p className="text-sm text-accent">
              Browser notification permission is blocked. Enable notifications in your
              browser site settings to turn alerts on.
            </p>
          ) : null}

          {errorMessage ? (
            <p role="alert" className="text-sm font-medium text-accent">
              {errorMessage}
            </p>
          ) : null}

          {statusMessage ? (
            <p className="text-sm font-medium text-teal">{statusMessage}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            {isSubscribed ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isBusy}
                onClick={() => void handleDisable()}
              >
                {isBusy ? "Updating…" : "Turn off push alerts"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                disabled={isBusy}
                onClick={() => void handleEnable()}
              >
                {isBusy ? "Enabling…" : "Enable push alerts"}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
