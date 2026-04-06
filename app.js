const API_URL =
  "https://images-api.nasa.gov/search?year_start=2026&q=orion&center=jsc&media_type=image";
const PAGE_SIZE = 15;

const galleryElement = document.querySelector("#gallery");
const statusMessageElement = document.querySelector("#status-message");
const resultsSummaryElement = document.querySelector("#results-summary");
const templateElement = document.querySelector("#photo-card-template");
const showMoreButtonElement = document.querySelector("#show-more-button");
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

function setStatus(message, details = "") {
  statusMessageElement.textContent = message;
  resultsSummaryElement.textContent = details;
}

function getPreferredImageLink(links = []) {
  return (
    links.find((link) => link.rel === "preview" && link.render === "image") ||
    links.find((link) => link.render === "image") ||
    null
  );
}

function normalizeItem(item) {
  const metadata = item?.data?.[0];
  const imageLink = getPreferredImageLink(item?.links);
  const sizeLinks = (item?.links || []).reduce((accumulator, link) => {
    if (!link?.href || link.render !== "image") {
      return accumulator;
    }

    const match = link.href.match(/~(thumb|small|medium|large|orig)\./);

    if (match) {
      accumulator[match[1]] = link.href;
    }

    return accumulator;
  }, {});

  if (!metadata?.date_created || !metadata?.title || !imageLink?.href) {
    return null;
  }

  return {
    dateCreated: new Date(metadata.date_created),
    title: metadata.title,
    description: metadata.description || metadata.description_508 || "",
    imageUrl: imageLink.href,
    nasaId: metadata.nasa_id || metadata.title,
    href: item.href || imageLink.href,
    photographer: metadata.photographer || "",
    center: metadata.center || "",
    location: metadata.location || "",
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

  activePhoto = photo;
  modalImageElement.src = getDisplayImageUrl(photo);
  modalImageElement.alt = photo.title;
  modalDateElement.textContent = formatDate(photo.dateCreated);
  modalTitleElement.textContent = photo.title;
  modalDescriptionElement.textContent = photo.description || "No description available.";
  renderMetadata(photo);
  renderDownloadActions(photo);
  photoModalElement.showModal();
}

function closePhotoModal() {
  activePhoto = null;
  photoModalElement.close();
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
    "Latest Orion thumbnails loaded.",
    `Showing ${photosToRender.length} of ${allPhotos.length} recent photo${allPhotos.length === 1 ? "" : "s"}.`
  );
  updateShowMoreButton();
}

showMoreButtonElement.addEventListener("click", () => {
  visibleCount = Math.min(visibleCount + PAGE_SIZE, allPhotos.length);
  renderVisiblePhotos();
});

modalCloseButtonElement.addEventListener("click", closePhotoModal);

photoModalElement.addEventListener("click", (event) => {
  const rect = photoModalElement.getBoundingClientRect();
  const isBackdropClick =
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom;

  if (isBackdropClick) {
    closePhotoModal();
  }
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

async function loadPhotos() {
  setStatus("Loading photos...", "Fetching NASA Orion imagery.");

  try {
    const response = await fetch(API_URL);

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
      .filter((photo) => Number.isFinite(photo.dateCreated.valueOf()))
      .sort((left, right) => right.dateCreated - left.dateCreated);

    if (allPhotos.length === 0) {
      galleryElement.replaceChildren();
      setStatus(
        "No Orion photos were available.",
        "The API responded successfully, but there were no usable image results to render."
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

loadPhotos();