// ads.js: sponsor adverts, managed from the admin section.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const admin = document.getElementById("adminSection");
  const pages = ["homeDashboard", "jobs"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (!client || !admin) return;

  const element = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  };

  const spaces = pages.map((page) => element("aside", "", page));

  const panel = element("section", "", admin);
  panel.className = "activation-card";
  element("h3", "Sponsor adverts", panel);
  const form = element("form", "", panel);
  form.innerHTML = `
    <input name="title" required maxlength="80" placeholder="Sponsor name">
    <textarea name="body" required maxlength="200"
      placeholder="Short message"></textarea>
    <input name="link" type="url" required pattern="https://.*"
      placeholder="https://...">
    <label>Last day <input name="ends_on" type="date" required></label>
    <button type="submit">Add advert</button>
    <p role="status"></p>`;
  const status = form.querySelector("p");
  const list = element("div", "", panel);

  async function load() {
    const { data, error } = await client
      .from("adverts")
      .select("*")
      .order("created_at", { ascending: false });
    const ads = error ? [] : data;
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Africa/Nairobi",
    });

    spaces.forEach((space) => {
      space.replaceChildren();
      ads.filter((ad) => ad.ends_on >= today).slice(0, 3).forEach((ad) => {
        const card = element("article", "", space);
        card.className = "job-card";
        element("small", "Advertisement", card);
        element("h4", ad.title, card);
        element("p", ad.body, card);
        const link = element("a", "Learn more", card);
        link.href = ad.link;
        link.target = "_blank";
        link.rel = "noopener noreferrer sponsored";
      });
    });

    list.replaceChildren();
    ads.forEach((ad) => {
      const row = element("p", `${ad.title} (until ${ad.ends_on}) `, list);
      const remove = element("button", "Remove", row);
      remove.type = "button";
      remove.addEventListener("click", async () => {
        const result = await client.from("adverts").delete().eq("id", ad.id);
        if (result.error) status.textContent = result.error.message;
        await load();
      });
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const ad = Object.fromEntries(new FormData(form));
    const { error } = await client.from("adverts").insert(ad);
    status.textContent = error ? error.message : "Advert added.";
    if (!error) form.reset();
    await load();
  });

  client.auth.onAuthStateChange(() => setTimeout(load, 0));
})();
