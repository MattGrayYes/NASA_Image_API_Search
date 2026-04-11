const API_BASE_URL = "https://images-api.nasa.gov/search";
const PAGE_SIZE = 15;
const MIN_YEAR = 1920;

const searchFormElement = document.querySelector("#search-form");
const yearStartSelectElement = document.querySelector("#year-start-select");
const yearEndSelectElement = document.querySelector("#year-end-select");
const galleryElement = document.querySelector("#gallery");
const statusSummaryElement = document.querySelector("#status-summary");
const templateElement = document.querySelector("#photo-card-template");
const showMoreButtonElement = document.querySelector("#show-more-button");
const filtersMoreDetailsElement = document.querySelector("#filters-more-details");
const filtersMoreToggleElement = document.querySelector("#filters-more-toggle");
const photoModalElement = document.querySelector("#photo-modal");
const modalCloseButtonElement = document.querySelector("#modal-close-button");
const modalImageElement = document.querySelector("#modal-image");
const modalDateElement = document.querySelector("#modal-date");
const modalTitleElement = document.querySelector("#modal-title");
const modalDescriptionElement = document.querySelector("#modal-description");
const modalMetadataElement = document.querySelector("#modal-metadata");
const downloadActionsElement = document.querySelector("#download-actions");

let allPhotos = [];
let visibleCount = PAGE_SIZE;
let activePhoto = null;

const DOWNLOAD_ORDER = ["thumb", "small", "medium", "large", "orig"];
const DOWNLOAD_LABELS = {
  thumb: "Download thumb",
  small: "Download small",
  medium: "Download medium",
  large: "Download large",
  orig: "Download original",
};
const SEARCH_PARAM_KEYS = [
  "q",
  "center",
  "description",
  "description_508",
  "keywords",
  "location",
  "nasa_id",
  "photographer",
  "secondary_creator",
  "title",
  "year_start",
  "year_end",
  "media_type",
];
const SEARCH_PARAM_LABELS = {
  q: "Query",
  center: "Center",
  description: "Description",
  description_508: "508",
  keywords: "Keywords",
  location: "Location",
  media_type: "Media",
  nasa_id: "NASA ID",
  photographer: "Photographer",
  secondary_creator: "Secondary creator",
  title: "Title",
  year_start: "From",
  year_end: "To",
};

let activeSearch = null;

function supportsDialog() {
  return (
    typeof photoModalElement?.showModal === "function" &&
    typeof photoModalElement?.close === "function"
  );
}

function setStatus(message, details = "") {
  statusSummaryElement.textContent = details ? `${message} ${details}` : message;
}

function syncFiltersToggleState() {
  if (!filtersMoreDetailsElement || !filtersMoreToggleElement) {
    return;
  }

  filtersMoreToggleElement.setAttribute(
    "aria-expanded",
    filtersMoreDetailsElement.open ? "true" : "false"
  );
}

function populateYearOptions() {
  const currentYear = new Date().getFullYear();
  const yearOptions = [];

  for (let year = currentYear; year >= MIN_YEAR; year -= 1) {
    yearOptions.push(`<option value="${year}">${year}</option>`);
  }

  const optionMarkup = yearOptions.join("");

  [yearStartSelectElement, yearEndSelectElement].forEach((selectElement) => {
    const defaultYear = selectElement.dataset.defaultYear || "";

    selectElement.insertAdjacentHTML("beforeend", optionMarkup);

    if (defaultYear) {
      selectElement.value = defaultYear;
    }
  });
}

function initializeFiltersToggle() {
  if (!filtersMoreDetailsElement || !filtersMoreToggleElement) {
    return;
  }

  syncFiltersToggleState();

  filtersMoreToggleElement.addEventListener("click", () => {
    filtersMoreDetailsElement.open = !filtersMoreDetailsElement.open;
    syncFiltersToggleState();
  });

  filtersMoreDetailsElement.addEventListener("toggle", syncFiltersToggleState);
}

function buildSearchParams() {
  const formData = new FormData(searchFormElement);
  const params = new URLSearchParams();

  SEARCH_PARAM_KEYS.forEach((key) => {
    if (key === "media_type") {
      return;
    }

    const value = formData.get(key)?.toString().trim();

    if (value) {
      params.set(key, value);
    }
  });

  const mediaTypes = formData
    .getAll("media_type")
    .map((value) => value.toString().trim())
    .filter(Boolean);

  if (mediaTypes.length > 0) {
    params.set("media_type", mediaTypes.join(","));
  }

  return params;
}

function describeSearch(params) {
  const query = params.get("q") || "all terms";
  const filterParts = SEARCH_PARAM_KEYS.filter((key) => key !== "q" && params.get(key)).map(
    (key) => `${SEARCH_PARAM_LABELS[key]}: ${params.get(key)}`
  );

  if (filterParts.length === 0) {
    return `Searched for: ${query}`;
  }

  return `Searched for: ${query}. Filters: ${filterParts.join(" · ")}`;
}

function getPreferredImageLink(links = []) {
  if (!Array.isArray(links)) {
    return null;
  }

  return (
    links.find(
      (link) => typeof link?.href === "string" && link.rel === "preview" && link.render === "image"
    ) ||
    links.find((link) => typeof link?.href === "string" && link.render === "image") ||
    null
  );
}

function normalizeItem(item) {
  if (!item || !Array.isArray(item.data) || item.data.length === 0) {
    return null;
  }

  const metadata = item.data[0];
  const imageLinks = Array.isArray(item.links) ? item.links : [];
  const imageLink = getPreferredImageLink(imageLinks);
  const sizeLinks = imageLinks.reduce((accumulator, link) => {
    if (!link?.href || link.render !== "image") {
      return accumulator;
    }

    const match = link.href.match(/~(thumb|small|medium|large|orig)\./);

    if (match) {
      accumulator[match[1]] = link.href;
    }

    return accumulator;
  }, {});

  const title = metadata?.title?.toString().trim();
  const description =
    metadata?.description?.toString().trim() || metadata?.description_508?.toString().trim() || "";
  const dateCreated = new Date(metadata?.date_created || "");

  if (!title || !imageLink?.href || Number.isNaN(dateCreated.valueOf())) {
    return null;
  }

  return {
    dateCreated,
    title,
    description,
    imageUrl: imageLink.href,
    nasaId: metadata?.nasa_id?.toString().trim() || title,
    href: typeof item.href === "string" ? item.href : imageLink.href,
    photographer: metadata?.photographer?.toString().trim() || "",
    center: metadata?.center?.toString().trim() || "",
    location: metadata?.location?.toString().trim() || "",
    keywords: Array.isArray(metadata.keywords) ? metadata.keywords : [],
    sizeLinks,
  };
}

function formatDate(date) {
  const showTime = !(
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    ...(showTime
      ? {
          timeStyle: "short",
        }
      : {}),
    timeZone: "UTC",
  }).format(date);
}

function truncateText(text, maxLength) {
  if (!text || text.length <= maxLength) {
    return text;
  }

  const shortened = text.slice(0, maxLength).trimEnd();
  const lastSpace = shortened.lastIndexOf(" ");

  return `${(lastSpace > 0 ? shortened.slice(0, lastSpace) : shortened).trimEnd()}...`;
}

function buildMetadata(photo) {
  return [
    ["NASA ID", photo.nasaId],
    ["Photographer", photo.photographer],
    ["Location", photo.location],
    ["Center", photo.center],
    ["Keywords", photo.keywords.slice(0, 6).join(", ")],
  ].filter(([, value]) => value);
}

function renderPhotos(photos) {
  const fragment = document.createDocumentFragment();

  photos.forEach((photo, index) => {
    const cardFragment = templateElement.content.cloneNode(true);
    const card = cardFragment.querySelector(".card");
    const link = cardFragment.querySelector(".card-link");
    const image = cardFragment.querySelector(".card-image");
    const date = cardFragment.querySelector(".card-date");
    const title = cardFragment.querySelector(".card-title");
    const description = cardFragment.querySelector(".card-description");

    card.style.animationDelay = `${index * 50}ms`;
    link.dataset.photoId = photo.nasaId;
    image.src = photo.imageUrl;
    image.alt = photo.title;
    date.textContent = formatDate(photo.dateCreated);
    title.textContent = photo.title;
    description.textContent = truncateText(photo.description, 130) || "No description available.";
    link.addEventListener("click", () => openPhotoModal(photo.nasaId));

    fragment.appendChild(cardFragment);
  });

  galleryElement.replaceChildren(fragment);
}

function getDisplayImageUrl(photo) {
  return photo.sizeLinks.large || photo.sizeLinks.orig || photo.sizeLinks.medium || photo.imageUrl;
}

function getDownloadOptions(photo) {
  return DOWNLOAD_ORDER.filter((size) => photo.sizeLinks[size]).map((size) => ({
    size,
    href: photo.sizeLinks[size],
    label: DOWNLOAD_LABELS[size],
  }));
}

async function downloadImage(url, filename, buttonElement) {
  const originalLabel = buttonElement.textContent;
  buttonElement.disabled = true;
  buttonElement.textContent = "Preparing...";

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}.`);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  } catch (error) {
    setStatus(
      "Direct download was unavailable.",
      "Opening the file in a new tab instead."
    );
    window.open(url, "_blank", "noopener,noreferrer");
  } finally {
    buttonElement.disabled = false;
    buttonElement.textContent = originalLabel;
  }
}

function renderDownloadActions(photo) {
  const options = getDownloadOptions(photo);
  const fragment = document.createDocumentFragment();

  options.forEach((option) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "download-button";
    button.textContent = option.label;
    button.addEventListener("click", () => {
      const extension = option.href.split(".").pop()?.split("?")[0] || "jpg";
      const filename = `${photo.nasaId}-${option.size}.${extension}`;
      downloadImage(option.href, filename, button);
    });

    fragment.appendChild(button);
  });

  downloadActionsElement.replaceChildren(fragment);
}

function renderMetadata(photo) {
  const entries = buildMetadata(photo);
  const fragment = document.createDocumentFragment();

  entries.forEach(([label, value]) => {
    const term = document.createElement("dt");
    const definition = document.createElement("dd");

    term.textContent = label;
    definition.textContent = value;
    fragment.appendChild(term);
    fragment.appendChild(definition);
  });

  modalMetadataElement.replaceChildren(fragment);
}

function openPhotoModal(photoId) {
  const photo = allPhotos.find((entry) => entry.nasaId === photoId);

  if (!photo) {
    return;
  }

  if (!supportsDialog()) {
    setStatus(
      "The built-in photo viewer is unavailable in this browser.",
      "Opening the full image in a new tab instead."
    );
    window.open(getDisplayImageUrl(photo), "_blank", "noopener,noreferrer");
    return;
  }

  activePhoto = photo;
  modalImageElement.src = getDisplayImageUrl(photo);
  modalImageElement.alt = photo.title;
  modalDateElement.textContent = formatDate(photo.dateCreated);
  modalTitleElement.textContent = photo.title;
  modalDescriptionElement.textContent = photo.description || "No description available.";
  renderMetadata(photo);
  renderDownloadActions(photo);

  if (!photoModalElement.open) {
    photoModalElement.showModal();
    setPageScrollable(false);
  }
}

function closePhotoModal() {
  if (!supportsDialog() || !photoModalElement.open) {
    activePhoto = null;
    return;
  }

  photoModalElement.close();
  setPageScrollable(true);
}

function updateShowMoreButton() {
  const hasMorePhotos = visibleCount < allPhotos.length;
  showMoreButtonElement.hidden = !hasMorePhotos;

  if (hasMorePhotos) {
    const remaining = allPhotos.length - visibleCount;
    const nextCount = Math.min(PAGE_SIZE, remaining);
    showMoreButtonElement.textContent = `Show ${nextCount} more`;
  }
}

function renderVisiblePhotos() {
  const photosToRender = allPhotos.slice(0, visibleCount);
  renderPhotos(photosToRender);
  setStatus(
    `${describeSearch(activeSearch)}. Showing ${photosToRender.length} of ${allPhotos.length} recent photo${allPhotos.length === 1 ? "" : "s"}.`
  );
  updateShowMoreButton();
}

showMoreButtonElement.addEventListener("click", () => {
  visibleCount = Math.min(visibleCount + PAGE_SIZE, allPhotos.length);
  renderVisiblePhotos();
});

modalCloseButtonElement.addEventListener("click", closePhotoModal);

photoModalElement.addEventListener("click", (event) => {
  if (event.target === photoModalElement) {
    closePhotoModal();
  }
});

photoModalElement.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePhotoModal();
});

photoModalElement.addEventListener("close", () => {
  activePhoto = null;
  modalImageElement.removeAttribute("src");
  modalImageElement.alt = "";
  modalDateElement.textContent = "";
  modalTitleElement.textContent = "";
  modalDescriptionElement.textContent = "";
  modalMetadataElement.replaceChildren();
  downloadActionsElement.replaceChildren();
});

function setPageScrollable(scrollable){
  if(scrollable){
    document.body.style.overflow = "scroll";
  }
  else{
    document.body.style.overflow = "hidden"
  }
}

async function loadPhotos(params = buildSearchParams()) {
  activeSearch = params;
  setStatus("Loading photos...", describeSearch(params));

  try {
    const response = await fetch(`${API_BASE_URL}?${params.toString()}`);

    if (!response.ok) {
      throw new Error(`NASA API request failed with status ${response.status}.`);
    }

    const payload = await response.json();
    const items = payload?.collection?.items;

    if (!Array.isArray(items)) {
      throw new Error("NASA API returned an unexpected response shape.");
    }

    allPhotos = items
      .map(normalizeItem)
      .filter(Boolean)
      .sort((left, right) => right.dateCreated - left.dateCreated);

    if (allPhotos.length === 0) {
      galleryElement.replaceChildren();
      setStatus(
        "No matching NASA images were available.",
        `${describeSearch(params)}. No usable image results were returned.`
      );
      updateShowMoreButton();
      return;
    }

    visibleCount = PAGE_SIZE;
    renderVisiblePhotos();
  } catch (error) {
    allPhotos = [];
    galleryElement.replaceChildren();
    setStatus(
      "Unable to load NASA photos right now.",
      error instanceof Error ? error.message : "Unknown error while fetching NASA imagery."
    );
    updateShowMoreButton();
  }
}

searchFormElement.addEventListener("submit", (event) => {
  event.preventDefault();
  visibleCount = PAGE_SIZE;
  loadPhotos(buildSearchParams());
});

populateYearOptions();
initializeFiltersToggle();
loadPhotos();