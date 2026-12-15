import { get, set } from "idb-keyval";
const $ = (s) => document.querySelector(s);
const stevenson = {
  address: "49 Stevenson St, San Francisco, CA 94105",
  door: [665, 190],
};
const escape = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
async function photo(file, receipt) {
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  const ratio = Math.min(
    1,
    (receipt ? 1900 : 950) / Math.max(img.width, img.height),
  );
  c.width = img.width * ratio;
  c.height = img.height * ratio;
  if (!receipt) ctx.filter = "saturate(1.2) contrast(1.05)";
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.88);
}
async function readReceipt(url) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/tesseract-core-lstm.wasm.js",
    langPath: location.origin + "/ocr",
    errorHandler: () => {},
  });
  try {
    const { data } = await worker.recognize(url);
    return data.text
      .split("\n")
      .filter(
        (line) =>
          /\d+[.,]\d{2}/.test(line) &&
          !/\b(tax|total|subtotal|tip|cash|change|balance|visa|discount|payment)\b/i.test(
            line,
          ),
      )
      .map((s) =>
        s
          .replace(/^\s*\d+\s*[xX]?\s+/, "")
          .replace(/\s*[$]?\d+[.,]\d{2}.*$/, "")
          .replace(/^[^a-z0-9(]+/i, "")
          .trim(),
      )
      .filter((s) => s.replace(/[^a-z]/gi, "").length >= 2);
  } finally {
    await worker.terminate();
  }
}
export function journal(icons, position, renderPlaces) {
  const modal = $("dialog"),
    section = $("section");
  let entries = [],
    places = [];
  const ready = Promise.all([
    get("meals"),
    get("seeded"),
    fetch("/seed.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ])
    .then(async ([rows, seeded, seed]) => {
      const stored = rows || [];
      let meals = stored.map(({ receipt, ...m }) => m);
      let changed = stored.some((m) => m.receipt);
      if (seed && seed.version !== seeded) {
        for (const item of seed.items) {
          if (
            !meals.some(
              (m) => m.name === item.name && m.restaurant === item.restaurant,
            )
          )
            meals.push({ ...item, id: crypto.randomUUID() });
        }
        await set("seeded", seed.version);
        changed = true;
      }
      if (changed) await set("meals", meals);
      refresh(meals);
    })
    .catch(() => {
      entries = null;
      $("#count").textContent = "!";
    });
  function refresh(rows) {
    entries = rows;
    $("#count").textContent = rows.length;
    places = [];
    for (const m of rows) {
      let p = places.find((p) => p.name === m.restaurant);
      if (!p) {
        p = { name: m.restaurant, door: m.position || [...position] };
        if (m.restaurant === "Yank Sing · Stevenson")
          Object.assign(p, stevenson, {
            address: m.address ?? stevenson.address,
          });
        places.push(p);
      }
      p.address ||= m.address;
    }
    renderPlaces(places);
  }
  function show(html) {
    section.innerHTML = html;
    icons();
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  $("#close").onclick = () => modal.close();
  modal.onclick = (e) => {
    if (e.target === modal) modal.close();
  };
  $("#log").onclick = () => log();
  $("#add").onclick = () => form();
  async function importVisit(file) {
    if (!file) return;
    const status = $("#importStatus");
    try {
      const {
        restaurant,
        address,
        menuPhoto,
        items,
        receipt,
        photo,
        position: point,
      } = JSON.parse(await file.text());
      const jpeg = (s) =>
        typeof s === "string" &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s);
      const valid = (s) => typeof s === "string" && s.trim() && s.length <= 100;
      if (
        !valid(restaurant) ||
        !Array.isArray(items) ||
        !items.length ||
        (address !== undefined && !valid(address)) ||
        (menuPhoto !== undefined && !jpeg(menuPhoto)) ||
        (receipt !== undefined && !jpeg(receipt)) ||
        (photo !== undefined && !jpeg(photo)) ||
        (!menuPhoto && !(receipt && photo)) ||
        !Array.isArray(point) ||
        point.length !== 2 ||
        !point.every(Number.isFinite)
      )
        throw Error();
      const rows = items.map(({ name, again, food }) => {
        if (!valid(name) || typeof again !== "boolean" || (food && !jpeg(food)))
          throw Error();
        return {
          id: crypto.randomUUID(),
          restaurant,
          address,
          menuPhoto,
          name,
          again,
          food: food || null,
          photo,
          position: point,
        };
      });
      if (
        entries.some(
          (m) =>
            m.restaurant === restaurant &&
            items.some((it) => it.name === m.name),
        )
      ) {
        status.textContent = "This visit is already in your log.";
        return;
      }
      const next = [...rows, ...entries];
      await set("meals", next);
      refresh(next);
      log(restaurant);
    } catch {
      status.textContent =
        "Could not import this visit. Choose a Bite Bay visit file.";
    }
  }
  async function log(restaurant) {
    await ready;
    if (!entries)
      return show(
        "<h2>Storage unavailable</h2>Enable browser storage to use your food log.",
      );
    const rows = restaurant
      ? entries.filter((m) => m.restaurant === restaurant)
      : entries;
    const shot = restaurant && rows.find((m) => m.photo)?.photo;
    const menuPhoto = restaurant && rows.find((m) => m.menuPhoto)?.menuPhoto;
    const address = places.find((p) => p.name === restaurant)?.address;
    show(`<h2>${restaurant ? escape(restaurant) : "Food log"}</h2>
    ${address ? `<p>${escape(address)}</p>` : ""}
    ${shot ? `<img class="scene" alt="Table photo" src="${shot}">` : ""}
    ${menuPhoto ? `<details><summary>View menu</summary><img class="scene" alt="Restaurant menu" src="${menuPhoto}"></details>` : ""}
    ${
      rows.length
        ? rows
            .map(
              (
                m,
              ) => `<button class="row"><span class="thumb">${m.food ? `<img src="${m.food}" alt="">` : '<i data-lucide="utensils"></i>'}</span>
    <div>${escape(m.name)}${restaurant ? "" : `<small>${escape(m.restaurant)}</small>`}<small class="${m.again ? "yes" : "no"}">${m.again ? "Would" : "Wouldn’t"} order again</small></div><i data-lucide="pencil"></i></button>`,
            )
            .join("")
        : "<p>Tap a spot on the map to log your first dish there.</p>"
    }
    <button class="primary wide" id="new"><i data-lucide="plus"></i>Log food</button>
    ${restaurant ? "" : `<button class="wide" id="importVisit">Import visit</button><input type="file" hidden id="visit" accept=".json"><small id="importStatus" role="status"></small>`}`);
    section
      .querySelectorAll(".row")
      .forEach((el, i) => (el.onclick = () => form(rows[i])));
    $("#new").onclick = () => form({ restaurant });
    if (!restaurant) {
      $("#importVisit").onclick = () => $("#visit").click();
      $("#visit").onchange = (e) => importVisit(e.target.files[0]);
    }
  }
  function form(meal = {}) {
    show(`<h2>${meal.id ? "Edit entry" : "Log food"}</h2>
 <form>
 <label>Restaurant<input name="restaurant" maxlength="100" required list="places" placeholder="Choose or type a restaurant" value="${escape(meal.restaurant || "")}"></label>
 <datalist id="places">${places.map((p) => `<option value="${escape(p.name)}">`).join("")}</datalist>
 <label>Address (optional)<input name="address" placeholder="Street address"></label>
 <div class="uploads">
 <label><input type="file" id="food" multiple accept="image/*"><i data-lucide="camera"></i>Add photos</label>
 <div><label><input type="file" id="receipt" accept="image/*"><i data-lucide="receipt-text"></i>Scan receipt</label><div class="preview"></div></div>
 </div>
 <small>One photo per dish. Tap the check to change your rating.</small>
 <div id="dishes"></div>
 <button type="button" id="another"><i data-lucide="plus"></i>Add another dish</button>
 <small id="status" role="status"></small>
 <button class="primary wide" type="submit">Save entry</button>
 ${meal.id ? '<button type="button" id="delete"><i data-lucide="trash-2"></i>Delete entry</button>' : ""}
 </form>`);
    const f = $("form"),
      status = $("#status"),
      save = f.querySelector("[type=submit]"),
      dishes = $("#dishes");
    const place = () =>
      places.find((p) => p.name === f.restaurant.value.trim());
    let suggested = "";
    f.restaurant.oninput = () => {
      const address = place()?.address || "";
      if (!f.address.value || f.address.value === suggested)
        f.address.value = address;
      suggested = address;
    };
    f.restaurant.oninput();
    let pending = 0;
    const items = [];
    function addDish({ name = "", again = true, food = null } = {}) {
      const item = { name, again, food };
      items.push(item);
      return item;
    }
    addDish(meal);
    function preview(box, url, type, remove) {
      box.innerHTML = `<button type="button" class="view"><img src="${url}" alt="View ${type}"></button><button type="button" class="remove">Remove</button>`;
      box.querySelector(".view").onclick = () =>
        box.classList.toggle("expanded");
      box.querySelector(".remove").onclick = remove;
    }
    function renderDishes() {
      dishes.replaceChildren();
      for (const [i, item] of items.entries()) {
        const row = document.createElement("div");
        row.className = "scanrow";
        if (item.food) {
          const box = document.createElement("div");
          box.className = "preview";
          preview(box, item.food, "food photo", () => {
            item.food = null;
            renderDishes();
          });
          row.append(box);
        }
        const name = document.createElement("input");
        name.name = "dish";
        name.value = item.name;
        name.required = true;
        name.maxLength = 100;
        name.placeholder = "Food name";
        name.setAttribute("aria-label", `Food name ${i + 1}`);
        name.oninput = () => (item.name = name.value);
        const rate = document.createElement("button");
        rate.type = "button";
        rate.className = `rate ${item.again ? "yes" : "no"}`;
        rate.title = item.again ? "Would order again" : "Wouldn’t order again";
        rate.innerHTML = `<i data-lucide="${item.again ? "check" : "x"}"></i>`;
        rate.onclick = () => {
          item.again = !item.again;
          renderDishes();
        };
        row.append(name, rate);
        if (items.length > 1 && !(meal.id && i === 0)) {
          const del = document.createElement("button");
          del.type = "button";
          del.className = "delrow";
          del.title = "Remove this dish";
          del.innerHTML = '<i data-lucide="trash-2"></i>';
          del.onclick = () => {
            items.splice(i, 1);
            renderDishes();
          };
          row.append(del);
        }
        dishes.append(row);
      }
      save.textContent =
        items.length > 1 ? `Save ${items.length} entries` : "Save entry";
      icons();
    }
    renderDishes();
    $("#another").onclick = () => {
      addDish();
      renderDishes();
      dishes.lastElementChild.querySelector("input").focus();
    };
    function clearScan() {
      for (const [i, item] of [...items.entries()].reverse()) {
        if (!item.scanned) continue;
        if (item.food || (meal.id && !i)) {
          item.name = "";
          delete item.scanned;
        } else items.splice(i, 1);
      }
      if (!items.length) addDish();
      renderDishes();
    }
    async function scan(url) {
      const box = f.querySelector(".uploads .preview");
      clearScan();
      box.classList.remove("expanded");
      preview(box, url, "receipt", () => {
        box.replaceChildren();
        box.classList.remove("expanded");
        clearScan();
        status.textContent = "";
      });
      status.textContent = "Reading receipt on this device…";
      const names = await readReceipt(url);
      if (!box.childElementCount) return;
      for (const name of names) {
        const item = items.find((it) => !it.name.trim()) || addDish();
        item.name = name;
        item.scanned = true;
      }
      renderDishes();
      status.textContent = names.length
        ? "Edit each dish, tap the icon to change its rating, or remove it."
        : "No dishes detected. Enter the food name above.";
    }
    for (const input of f.querySelectorAll("[type=file]")) {
      input.onchange = async () => {
        const files = [...input.files];
        input.value = "";
        if (!files.length) return;
        const receipt = input.id === "receipt";
        pending++;
        save.disabled = input.disabled = true;
        status.textContent = "";
        try {
          for (const file of files) {
            try {
              const url = await photo(file, receipt);
              if (receipt) await scan(url);
              else {
                const item = items.find((it) => !it.food) || addDish();
                item.food = url;
                renderDishes();
              }
            } catch {
              status.textContent = receipt
                ? "Could not scan. Enter the dish manually."
                : "Could not open an image. Try JPEG or PNG.";
            }
          }
        } finally {
          input.disabled = false;
          save.disabled = --pending > 0;
        }
      };
    }
    async function write(next) {
      save.disabled = true;
      try {
        await set("meals", next);
        refresh(next);
        log();
      } catch {
        status.textContent = "Could not save. Check available browser storage.";
        save.disabled = false;
      }
    }
    if (meal.id)
      $("#delete").onclick = () => {
        if (confirm("Delete this entry?"))
          write(entries.filter((m) => m.id !== meal.id));
      };
    f.onsubmit = async (e) => {
      e.preventDefault();
      await ready;
      if (!entries) {
        status.textContent = "Browser storage is unavailable.";
        return;
      }
      if (pending) return;
      const restaurant = f.restaurant.value.trim(),
        address = f.address.value.trim();
      if (!restaurant || items.some((item) => !item.name.trim())) {
        status.textContent = "Add a restaurant and a name for each dish.";
        return;
      }
      const point = place()?.door || meal.position || [...position];
      const rows = items.map((item, i) => ({
        ...(i === 0 ? meal : {}),
        id: (i === 0 && meal.id) || crypto.randomUUID(),
        restaurant,
        address,
        position: point,
        name: item.name.trim(),
        again: item.again,
        food: item.food,
      }));
      const next = entries.map((m) => {
        if (m.id === meal.id) return rows[0];
        return m.restaurant === restaurant ? { ...m, address } : m;
      });
      await write(meal.id ? next.concat(rows.slice(1)) : [...rows, ...next]);
    };
  }
  return (p) => log(p.name);
}
