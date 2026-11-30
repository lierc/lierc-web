// Push notifications for this browser. state is "checking" (finding out
// whether push works here), "unsupported" (no service worker, push or
// notifications here, or none set up on the server), "blocked"
// (notifications denied in the browser's settings), "off" or "on"; each
// change is a "change" event (the Settings dialog follows it).
class WebPush extends EventTarget {
  #app;

  constructor(app) {
    super();
    this.#app = app;
    this.state = "checking";

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/service-worker.js")
        .then(() => this.setup())
        .catch((e) => {
          console.log("Service worker not registered", e);
          this.set_state("unsupported");
        });
    }
    else {
      // after the constructor, so a listener added now sees the change
      queueMicrotask(() => this.set_state("unsupported"));
    }
  }

  get subscribed() {
    return this.state == "on";
  }

  set_state(state) {
    if (state == this.state)
      return;
    this.state = state;
    this.dispatchEvent(new Event("change"));
  }

  async setup() {
    if (!('showNotification' in ServiceWorkerRegistration.prototype)
        || !('PushManager' in window)) {
      console.log("Push notifications not supported.");
      this.set_state("unsupported");
      return;
    }

    if (Notification.permission === 'denied') {
      console.log("User blocked notifications.");
      this.set_state("blocked");
      return;
    }

    const serviceWorkerRegistration = await navigator.serviceWorker.ready;
    const subscription = await serviceWorkerRegistration.pushManager.getSubscription();
    if (subscription)
      this.set_enabled(true, subscription);
    else
      this.set_state("off");
  }

  async unsubscribe() {
    const serviceWorkerRegistration = await navigator.serviceWorker.ready;
    let subscription;
    try {
      subscription = await serviceWorkerRegistration.pushManager.getSubscription();
    }
    catch (e) {
      console.log("Error unsubscribing", e);
      return;
    }

    if (!subscription) {
      this.set_enabled(false);
      return;
    }

    try {
      await subscription.unsubscribe();
      this.set_enabled(false);
      // in the query, not the path: nginx merges the slashes in a path
      this.#app.api.delete("/notification/web_push", {}, { endpoint: subscription.endpoint });
    }
    catch (e) {
      console.log("Failed to unsubscribe", e);
    }
  }

  async subscribe() {
    const serviceWorkerRegistration = await navigator.serviceWorker.ready;
    const res = await this.#app.api.get("/notification/web_push_keys");
    const key = res['vapid_public_key'];
    if (!key) {
      // the API's VAPID_PUBLIC isn't set, so there's nothing to subscribe with
      console.log("Push notifications aren't configured on the server");
      alert("Push notifications aren't set up on this server.");
      this.set_state("unsupported");
      return;
    }
    const vapid = base64url.decode(key);

    try {
      const subscription = await serviceWorkerRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapid.buffer
      });
      this.set_enabled(true, subscription);
    }
    catch (e) {
      if (Notification.permission === 'denied') {
        console.log("Notifier permission denied");
        this.set_state("blocked");
      }
      else {
        console.log("Unable to subscribe", e);
        this.set_enabled(false);
      }
    }
  }

  set_enabled(bool, sub) {
    if (bool && sub)
      this.save(sub);
    this.set_state(bool ? "on" : "off");
  }

  // Sends the subscription to the API, as the browser's toJSON() gives it
  // (endpoint and base64url keys). If the API refuses it (it only takes
  // the browsers' push services), push is turned back off and the browser
  // unsubscribed, so the refused subscription isn't sent again on every load.
  async save(sub) {
    try {
      await this.#app.api.post("/notification/web_push", {
        body: sub.toJSON(),
        headers: { "content-type": "application/json" }
      });
    }
    catch (e) {
      console.log("Push subscription refused", e);
      this.set_enabled(false);
      try {
        await sub.unsubscribe();
      }
      catch (e) {
        console.log("Failed to unsubscribe", e);
      }
      alert(`Couldn't turn on push notifications: ${e}`);
    }
  }
}

export const Notifier = WebPush;
