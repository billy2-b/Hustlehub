// adverts.js: admin uploads banners; signed-in users see current ones.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const home = document.getElementById("homeDashboard");
  const jobs = document.getElementById("jobs");
  const admin = document.getElementById("adminSection");
  if (!client || !home || !jobs || !admin) return;

  const element = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  };
  const urlOf = (path) =>
    client.storage.from("ads").getPublicUrl(path).data.publicUrl;
  const today = () =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });

  // ---- Display areas ----
const areas = [document.getElementById("careerCentreSection")]
  .filter(Boolean)
  .map((page) => element("section", "", page));

  const banner = (advert, parent) => {
    const card = element("div", "", parent);
    element("small", "Advertisement", card);
    const link = element("a", "", card);
    link.href = advert.link_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer sponsored";
    const image = element("img", "", link);
    image.src = urlOf(advert.image_path);
    image.alt = advert.sponsor;
    image.style.cssText = "display:block;width:100%;height:auto";
  };

  async function show() {
    const { data, error } = await client
      .from("adverts")
      .select("*")
      .eq("approved", true)
      .gte("ends_on", today())
      .order("created_at", { ascending: false })
      .limit(3);
    areas.forEach((area) => {
      area.replaceChildren();
      if (!error) (data || []).forEach((advert) => banner(advert, area));
    });
  }

  // ---- Admin upload ----
  const panel = element("section", "", admin);
  panel.className = "activation-card";
  panel.innerHTML = `
    <h3>Adverts</h3>
    <form>
      <label>Sponsor name <input name="sponsor" required></label>
      <label>Sponsor website
        <input name="link" type="url" required placeholder="https://"></label>
      <label>Last day to show <input name="ends" type="date" required></label>
      <label>Banner image (JPG or PNG, up to 2 MB)
        <input name="image" type="file" accept="image/png,image/jpeg" required>
      </label>
      <button type="submit">Upload advert</button>
      <p role="status"></p>
    </form>
    <button type="button">Show all adverts</button>
    <div></div>`;

  const form = panel.querySelector("form");
  const upload = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  const listButton = panel.querySelector(":scope > button");
  const list = panel.querySelector(":scope > div");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = form.elements.image.files[0];
    const link = form.elements.link.value.trim();
    if (!/^https?:\/\//i.test(link)) {
      status.textContent = "The link must start with http:// or https://";
      return;
    }
    if (!["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 2097152) {
      status.textContent = "Use a JPG or PNG up to 2 MB.";
      return;
    }
    upload.disabled = true;
    status.textContent = "Uploading...";
    const path = crypto.randomUUID() +
      (file.type === "image/png" ? ".png" : ".jpg");
    let { error } = await client.storage.from("ads").upload(path, file);
    if (!error) {
      ({ error } = await client.from("adverts").insert({
        sponsor: form.elements.sponsor.value.trim(),
        link_url: link,
        ends_on: form.elements.ends.value,
        image_path: path,
        approved: true,
      }));
    }
    upload.disabled = false;
    status.textContent = error ? error.message : "Advert uploaded.";
    if (!error) {
      form.reset();
      show();
    }
  });

  async function loadList() {
    const { data, error } = await client
      .from("adverts")
      .select("*")
      .order("ends_on");
    list.replaceChildren();
    if (error) {
      list.textContent = error.message;
      return;
    }
    if (!data.length) list.textContent = "No adverts yet.";
    data.forEach((advert) => {
      const row = element("p", `${advert.sponsor}, until ${advert.ends_on} `,
        list);
      const remove = element("button", "Remove", row);
      remove.type = "button";
      remove.addEventListener("click", async () => {
        const result = await client
          .from("adverts").delete().eq("id", advert.id);
        if (result.error) {
          status.textContent = result.error.message;
          return;
        }
        await client.storage.from("ads").remove([advert.image_path]);
        await loadList();
        show();
      });
    });
  }

  listButton.addEventListener("click", loadList);

  // ---- Anyone: submit an advert and pay ----
  const sell = element("section", "", home);
  sell.className = "activation-card";
  sell.innerHTML = `
    <h3>Advertise here: KSh 200 per 7 days</h3>
    <p>We check every advert before it shows. If we refuse it, we refund you.
      No loans or "pay to get a job" offers.</p>
    <form>
      <label>Business name <input name="sponsor" required></label>
      <label>Website or social page
        <input name="link" type="url" required placeholder="https://"></label>
      <label>Banner (JPG or PNG, up to 2 MB)
        <input name="image" type="file" accept="image/png,image/jpeg" required>
      </label>
      <label>Number of days (1 to 90)
        <input name="days" type="number" min="1" max="90" value="7" required>
      </label>
      <label>M-Pesa number
        <input name="phone" required placeholder="0712345678" maxlength="10">
      </label>
      <button type="submit">Pay KSh 200</button>
      <p role="status"></p>
    </form>`;
  const sellForm = sell.querySelector("form");
  const sellButton = sellForm.querySelector("button");
  const sellStatus = sellForm.querySelector('[role="status"]');
  let draft = null; // reused if the person retries
  let draftDays = 0;

  sellForm.elements.days.addEventListener("input", () => {
    const days = Number(sellForm.elements.days.value);
    sellButton.textContent = days >= 1 && days <= 90
      ? `Pay KSh ${Math.ceil(days / 7) * 200}`
      : "Choose 1 to 90 days";
  });

  sellForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = sellForm.elements;
    const file = fields.image.files[0];
    const link = fields.link.value.trim();
    const phone = fields.phone.value.trim();
    if (!/^0(7|1)\d{8}$/.test(phone) || !/^https?:\/\//i.test(link) ||
        file.size > 2097152) {
      sellStatus.textContent =
        "Check the phone number, link and image size.";
      return;
    }
    const days = Number(fields.days.value);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      sellStatus.textContent = "Choose 1 to 90 whole days.";
      return;
    }
    sellButton.disabled = true;
    sellStatus.textContent = "Saving your advert...";
    try {
      const { data: auth } = await client.auth.getUser();
      if (!auth?.user) throw new Error("Please log in first.");
      if (!draft || draftDays !== days) {
        const type = file.type === "image/png" ? ".png" : ".jpg";
        const path = `${auth.user.id}/${crypto.randomUUID()}${type}`;
        const sent = await client.storage.from("ads").upload(path, file);
        if (sent.error) throw sent.error;
        const saved = await client
          .from("adverts")
          .insert({
            user_id: auth.user.id,
            sponsor: fields.sponsor.value.trim(),
            link_url: link,
            image_path: path,
            days,
          })
          .select("id")
          .single();
        if (saved.error) throw saved.error;
        draft = saved.data.id;
        draftDays = days;
      }
      const { data, error } = await client.functions.invoke(
        "mpesa-stk-push?action=advert",
        { body: { job_id: draft, phone: "254" + phone.slice(1) } },
      );
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(details?.error ||
          "Could not confirm. Check your phone before trying again.");
      }
      sellStatus.textContent = data.message +
        " Your advert shows after payment and approval.";
      draft = null;
      sellForm.reset();
      sellButton.textContent = "Pay KSh 200";
    } catch (error) {
      sellStatus.textContent = error.message;
    } finally {
      sellButton.disabled = false;
    }
  });

  // ---- Admin: approve paid adverts ----
  const review = element("section", "", admin);
  review.className = "activation-card";
  element("h3", "Paid adverts to approve", review);
  const refresh = element("button", "Refresh", review);
  refresh.type = "button";
  const queue = element("div", "", review);

  async function loadQueue() {
    queue.textContent = "Loading...";
    const paid = await client
      .from("job_post_payments")
      .select("job_id")
      .eq("status", "paid")
      .like("job_id", "ad:%");
    const waiting = paid.error ? paid : await client
      .from("adverts")
      .select("*")
      .eq("approved", false)
      .in("id", paid.data.map((p) => p.job_id.slice(3)));
    if (waiting.error) {
      queue.textContent = waiting.error.message;
      return;
    }
    queue.textContent = waiting.data.length ? "" : "Nothing waiting.";
    waiting.data.forEach((advert) => {
      const item = element("div", "", queue);
      banner(advert, item);
      element("p", `${advert.sponsor}: ${advert.link_url}`, item);
      const approve = element("button", `Approve for ${advert.days} days`, item);
      approve.type = "button";
      approve.addEventListener("click", async () => {
        const ends = new Date(Date.now() + (advert.days - 1) * 86400_000)
          .toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
        const { error } = await client
          .from("adverts")
          .update({ approved: true, ends_on: ends })
          .eq("id", advert.id);
        if (error) {
          element("p", error.message, item);
          return;
        }
        await loadQueue();
        show();
      });
    });
  }
  refresh.addEventListener("click", loadQueue);
  client.auth.onAuthStateChange(() => setTimeout(show, 0));
})();
