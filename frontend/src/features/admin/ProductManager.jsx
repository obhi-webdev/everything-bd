import InventoryReconciliation from "./InventoryReconciliation";

import "./adminDangerActions.css";
import "./productSearch.css";
import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Archive, RefreshCw, X, Search } from "lucide-react";
import { productApi } from "./productApi";
import ImageUploader from "./ImageUploader";
import {
  readImageMetadata,
  mergeImageMetadata,
  buildProductImages
} from "./productImageMetadata.js";
import ProductSeoEditor from "./ProductSeoEditor";

const CLOTHING_SIZE_PRESETS = {
  Men: ["XS", "S", "M", "L", "XL", "XXL"],
  Women: [
    "XS", "S", "M", "L", "XL",
    "32", "34", "36", "38", "40", "42", "44"
  ],
  Kids: [
    "0-1Y", "1-2Y", "3-4Y", "5-6Y",
    "7-8Y", "9-10Y", "11-12Y", "13-14Y"
  ]
};

function inferClothingType(variants = []) {
  const sizes = variants.map(
    item => String(item.size || "").toUpperCase()
  );

  if (sizes.some(size => /^[0-9]+-[0-9]+Y$/.test(size))) {
    return "Kids";
  }

  if (sizes.some(size => /^[0-9]{2}$/.test(size))) {
    return "Women";
  }

  return "Men";
}

const empty = {
  name: "", slug: "", sku: "", brand: "",
  category: "", description: "", price: "",
  compareAtPrice: "", stock: "0",
  version: 0,
  hasSizeVariants: false, sizeVariants: [],
  status: "draft", isFeatured: false,
  imagesText: "", imageMetadata: [],
  ingredientsText: "", benefitsText: "",
  seoTitle: "", seoDescription: ""
};

const slugify = (text) => text.toLowerCase().trim()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const toForm = (p) => ({
  name: p.name || "",
  slug: p.slug || "",
  sku: p.sku || "",
  brand: p.brand || "",
  category: p.category || "",
  description: p.description || "",
  price: String(p.price ?? ""),
  compareAtPrice: String(p.compareAtPrice ?? ""),
  stock: String(p.stock ?? 0),
  version: Number(p.__v ?? 0),
  hasSizeVariants: Boolean(p.hasSizeVariants),
  sizeVariants: (p.sizeVariants || []).map(v => ({
    size: String(v.size || ""),
    stock: String(v.stock ?? 0)
  })),
  status: p.status || "draft",
  isFeatured: Boolean(p.isFeatured),
  imagesText: (p.images || []).map(x => x.url).join("\n"),
  imageMetadata: readImageMetadata(p.images || []),
  ingredientsText: (p.ingredients || []).join("\n"),
  benefitsText: (p.benefits || []).join("\n"),
  seoTitle: p.seo?.title || "",
  seoDescription: p.seo?.description || ""
});

const lines = (text) => text.split("\n").map(x => x.trim()).filter(Boolean);

function toPayload(form) {
  const images = buildProductImages(
    form.imagesText,
    form.imageMetadata,
    form.name
  );

  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    sku: form.sku.trim(),
    brand: form.brand.trim(),
    category: form.category.trim(),
    description: form.description,
    price: Number(form.price),
    compareAtPrice: form.compareAtPrice === ""
      ? null : Number(form.compareAtPrice),
    stock: form.hasSizeVariants
      ? form.sizeVariants.reduce(
          (sum, v) => sum + Number(v.stock), 0
        )
      : Number(form.stock),
    hasSizeVariants: form.hasSizeVariants,
    sizeVariants: form.hasSizeVariants
      ? form.sizeVariants.map(v => ({
          size: v.size.trim().toUpperCase(),
          stock: Number(v.stock)
        }))
      : [],
    status: form.status,
    isFeatured: form.isFeatured,
    images,
    ingredients: lines(form.ingredientsText),
    benefits: lines(form.benefitsText),
    seo: {
      title: form.seoTitle,
      description: form.seoDescription
    }
  };
}

export default function ProductManager({ token }) {
  const [clothingType, setClothingType] = useState("Men");
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [availableCategories, setAvailableCategories] = useState([]);
  const [categoryError, setCategoryError] = useState("");
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await productApi.list(token);
      setProducts(result.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        load();
      }
    });

    return () => {
      active = false;
    };
  }, [load]);

  function change(key, value) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function addSize(size = "") {
    setForm(prev => {
      const normalized = size.trim().toUpperCase();

      if (
        normalized &&
        prev.sizeVariants.some(
          item => item.size.trim().toUpperCase() === normalized
        )
      ) {
        return prev;
      }

      return {
        ...prev,
        sizeVariants: [
          ...prev.sizeVariants,
          { size, stock: "0" }
        ]
      };
    });
  }

  function updateSize(index, key, value) {
    setForm(prev => ({
      ...prev,
      sizeVariants: prev.sizeVariants.map((v, i) =>
        i === index ? { ...v, [key]: value } : v
      )
    }));
  }

  function removeSize(index) {
    setForm(prev => ({
      ...prev,
      sizeVariants: prev.sizeVariants.filter((_, i) => i !== index)
    }));
  }

  useEffect(() => {
    let active = true;

    async function loadCategories() {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL ||
            "http://localhost:5001/api"}/categories`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error("Could not load categories");
        }

        const result = await response.json();

        if (active) {
          setAvailableCategories(
            (Array.isArray(result.data) ? result.data : [])
              .filter(item =>
                item._id &&
                item.name &&
                item.isActive !== false
              )
          );
          setCategoryError("");
        }
      } catch {
        if (active) {
          setCategoryError(
            "Unable to load categories. Check your backend."
          );
        }
      }
    }

    loadCategories();

    return () => { active = false; };
  }, []);

  function startCreate() {
    setClothingType("Men");
    setEditingId(null);
    setForm(empty);
    setError("");
    setNotice("");
    setShowForm(true);
  }

  function startEdit(product) {
    setClothingType(
      inferClothingType(product.sizeVariants || [])
    );
    setEditingId(product._id);
    setForm(toForm(product));
    setError("");
    setNotice("");
    setShowForm(true);
  }

  async function save(event) {
    event.preventDefault();

    const originalProduct = editingId
      ? products.find(item => item._id === editingId)
      : null;

    const validCategory = availableCategories.some(
      item => item.name === form.category
    );

    const unchangedLegacyCategory =
      Boolean(editingId) &&
      Boolean(originalProduct) &&
      originalProduct.category === form.category;

    if (!validCategory && !unchangedLegacyCategory) {
      setError(
        categoryError ||
        "Please select an active category from Category Management."
      );
      return;
    }

    event.preventDefault();
    if (uploadingImages) return;
    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (form.hasSizeVariants) {
        const variants = form.sizeVariants;
        const names = variants.map(v => v.size.trim().toUpperCase());

        if (
          variants.length === 0 ||
          names.some(name =>
            !/^[A-Z0-9 -]{1,30}$/.test(name)
          ) ||
          new Set(names).size !== names.length ||
          variants.some(v =>
            v.stock === "" ||
            !Number.isInteger(Number(v.stock)) ||
            Number(v.stock) < 0
          )
        ) {
          throw new Error(
            "Add unique sizes with valid, non-negative stock."
          );
        }

      }

      if (
        !form.hasSizeVariants &&
        (
          form.stock.trim() === "" ||
          !Number.isSafeInteger(Number(form.stock)) ||
          Number(form.stock) < 0
        )
      ) {
        throw new Error(
          "Stock must be a valid non-negative whole number."
        );
      }

      const payload = toPayload(form);
      if (editingId) {
        if (!originalProduct) {
          throw new Error(
            "Product not found. Refresh and edit again."
          );
        }

        const originalPayload = toPayload(
          toForm(originalProduct)
        );

        const patch = Object.fromEntries(
          Object.entries(payload).filter(([key, value]) =>
            JSON.stringify(value) !==
            JSON.stringify(originalPayload[key])
          )
        );

        // Preserve inventory consistency for size changes.
        if (
          Object.hasOwn(patch, "stock") ||
          Object.hasOwn(patch, "sizeVariants") ||
          Object.hasOwn(patch, "hasSizeVariants")
        ) {
          patch.stock = payload.stock;

          if (
            payload.hasSizeVariants ||
            Object.hasOwn(patch, "hasSizeVariants")
          ) {
            patch.hasSizeVariants = payload.hasSizeVariants;
            patch.sizeVariants = payload.sizeVariants;
          }
        }

        if (!Object.keys(patch).length) {
          setNotice("No product changes detected.");
          return;
        }

        const previousLabels =
          originalPayload.sizeVariants.map(v => v.size);

        const nextLabels = new Set(
          payload.sizeVariants.map(v => v.size)
        );

        const configurationChanged =
          originalPayload.hasSizeVariants !==
            payload.hasSizeVariants ||
          previousLabels.some(
            size => !nextLabels.has(size)
          );

        if (configurationChanged) {
          const confirmed = window.confirm(
            "You are changing the inventory size configuration. " +
            "Historical orders will remain unchanged. " +
            "Stock returned from older cancelled orders may require " +
            "manual allocation in Stock Reconciliation. " +
            "Confirm that the new size stock quantities are correct."
          );

          if (!confirmed) return;
        }

        await productApi.update(
          token, editingId, patch, form.version
        );
      } else {
        await productApi.create(token, payload);
      }
      setShowForm(false);
      setEditingId(null);
      setNotice("Product saved successfully.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function archive(product) {
    if (!window.confirm(`Archive "${product.name}"?`)) return;
    setError("");
    try {
      await productApi.archive(token, product._id);
      setNotice("Product archived.");
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const normalizedSearch = productSearch.trim().toLowerCase();

  const filteredProducts = products.filter(product => {
    if (!normalizedSearch) return true;

    return [
      product.name,
      product.sku,
      product.brand,
      product.category
    ].some(value =>
      String(value ?? "")
        .toLowerCase()
        .includes(normalizedSearch)
    );
  });

  return (
    <div className="pm">
      <div className="pm-heading">
        <div>
          <h2>Product Management</h2>
          <p>Manage your skincare catalog and inventory.</p>
        </div>
        <div className="pm-actions">
          <button onClick={load} disabled={loading}>
            <RefreshCw size={16}/> Refresh
          </button>
          <button className="pm-primary" onClick={startCreate}>
            <Plus size={17}/> Add Product
          </button>
        </div>
      </div>

      {!showForm && (
        <InventoryReconciliation
          token={token}
          onResolved={load}
        />
      )}

      <div className="ebd-product-search">
        <div className="ebd-product-search-field">
          <Search size={19} aria-hidden="true" />

          <input
            type="search"
            aria-label="Search admin products"
            placeholder="Search name, SKU, brand or category..."
            value={productSearch}
            onChange={event =>
              setProductSearch(event.target.value)
            }
          />

          {productSearch && (
            <button
              type="button"
              aria-label="Clear product search"
              onClick={() => setProductSearch("")}
            >
              <X size={17} />
            </button>
          )}
        </div>

        <div className="ebd-product-search-meta" role="status">
          {normalizedSearch
            ? `${filteredProducts.length} of ${products.length} products found`
            : `${products.length} products loaded`}
        </div>
      </div>

      {error && <p className="pm-error" role="alert">{error}</p>}
      {notice && <p className="pm-success" role="status">{notice}</p>}

      {showForm && (
        <section className="pm-panel">
          <div className="pm-panel-heading">
            <h3>{editingId ? "Edit Product" : "Add New Product"}</h3>
            <button onClick={() => setShowForm(false)}
              aria-label="Close form"><X size={20}/></button>
          </div>
          <form onSubmit={save}>
            <div className="pm-form-grid">
              <label>Product Name *
                <input required minLength={3} value={form.name}
                  onChange={e => {
                    const name = e.target.value;
                    setForm(prev => ({
                      ...prev, name,
                      slug: !editingId && prev.slug === slugify(prev.name)
                        ? slugify(name) : prev.slug
                    }));
                  }}/>
              </label>
              <label>Slug *
                <input required pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={form.slug}
                  onChange={e => change("slug", e.target.value)}/>
              </label>
              <label>SKU *
                <input required value={form.sku}
                  onChange={e => change("sku", e.target.value)}/>
              </label>
              <label>Brand
                <input value={form.brand}
                  onChange={e => change("brand", e.target.value)}/>
              </label>
              <label>Category *
                <select
                  required
                  value={form.category}
                  onChange={e => change("category", e.target.value)}
                >
                  <option value="">
                    Select existing category
                  </option>
                  {form.category &&
                    !availableCategories.some(
                      item => item.name === form.category
                    ) && (
                      <option
                        value={form.category}
                        disabled={
                          !editingId ||
                          !products.some(item =>
                            item._id === editingId &&
                            item.category === form.category
                          )
                        }
                      >
                        {form.category} (Existing product category)
                      </option>
                    )}
                  {availableCategories.map(item => (
                    <option key={item._id} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>Status
                <select value={form.status}
                  onChange={e => change("status", e.target.value)}>
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
              <label>Selling Price (BDT) *
                <input required type="number" min="0" step="0.01"
                  value={form.price}
                  onChange={e => change("price", e.target.value)}/>
              </label>
              <label>Original Price (BDT)
                <input type="number" min="0" step="0.01"
                  value={form.compareAtPrice}
                  onChange={e => change("compareAtPrice", e.target.value)}/>
              </label>
              <label>Stock *
                <input
                  required={!form.hasSizeVariants}
                  type="number"
                  min="0"
                  step="1"
                  readOnly={form.hasSizeVariants}
                  value={
                    form.hasSizeVariants
                      ? form.sizeVariants.reduce(
                          (sum, v) =>
                            sum + (Number(v.stock) || 0),
                          0
                        )
                      : form.stock
                  }
                  onChange={e =>
                    change("stock", e.target.value)
                  }
                />
                {form.hasSizeVariants && (
                  <small>
                    Automatically calculated from size stock.
                  </small>
                )}
              </label>
              <div className="pm-size-control">
                <label className="pm-checkbox">
                  <input
                    type="checkbox"
                    checked={form.hasSizeVariants}
                    onChange={e =>
                      change("hasSizeVariants", e.target.checked)
                    }
                  />
                  Enable Size Variations (Optional)
                </label>
              </div>

              <label className="pm-checkbox">
                <input type="checkbox" checked={form.isFeatured}
                  onChange={e => change("isFeatured", e.target.checked)}/>
                Featured Product
              </label>
            </div>

            {form.hasSizeVariants && (
              <div className="pm-size-panel">
                <h4>Available Sizes & Stock</h4>
                <p>
                  Add the sizes offered for this product.
                  Total stock is calculated automatically.
                </p>

                <div className="pm-clothing-type">
                  <span className="pm-clothing-type-label">
                    Clothing Type
                  </span>

                  <div
                    className="pm-clothing-type-options"
                    role="group"
                    aria-label="Clothing size category"
                  >
                    {Object.keys(CLOTHING_SIZE_PRESETS).map(type => (
                      <button
                        key={type}
                        type="button"
                        className={
                          clothingType === type ? "is-active" : ""
                        }
                        aria-pressed={clothingType === type}
                        onClick={() => setClothingType(type)}
                      >
                        {type}
                      </button>
                    ))}
                  </div>

                  <p>
                    Select a clothing type to show suggested sizes.
                    Existing sizes and stock are preserved.
                  </p>
                </div>

                <div className="pm-size-presets">
                  {CLOTHING_SIZE_PRESETS[clothingType].map(size => (
                    <button
                      key={size}
                      type="button"
                      disabled={form.sizeVariants.some(v =>
                        v.size.trim().toUpperCase() === size
                      )}
                      onClick={() => addSize(size)}
                    >
                      + {size}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => addSize()}
                  >
                    + Custom Size
                  </button>
                </div>

                <div className="pm-size-rows">
                  {form.sizeVariants.map((variant, index) => (
                    <div className="pm-size-row" key={index}>
                      <label>
                        Size
                        <input
                          value={variant.size}
                          maxLength={30}
                          placeholder="e.g. M, 38, 42"
                          onChange={e =>
                            updateSize(index, "size", e.target.value)
                          }
                        />
                      </label>

                      <label>
                        Stock
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={variant.stock}
                          onChange={e =>
                            updateSize(index, "stock", e.target.value)
                          }
                        />
                      </label>

                      <button
                        type="button"
                        className="pm-size-remove"
                        onClick={() => removeSize(index)}
                        aria-label="Remove size"
                      >
                        <X size={17}/>
                      </button>
                    </div>
                  ))}
                </div>

                <strong>
                  Total Stock: {form.sizeVariants.reduce(
                    (sum, v) => sum + (
                      Number.isFinite(Number(v.stock))
                        ? Number(v.stock) : 0
                    ), 0
                  )}
                </strong>

                <p>
                  Stock is tracked separately for each size.
                  Customers select a size before checkout.
                </p>
              </div>
            )}

            <label>Description
              <textarea rows={3} value={form.description}
                onChange={e => change("description", e.target.value)}/>
            </label>
            <ImageUploader
              token={token}
              urls={form.imagesText}
              onChange={(value, uploaded = []) => {
                setForm(prev => ({
                  ...prev,
                  imagesText: value,
                  imageMetadata: mergeImageMetadata(
                    prev.imageMetadata,
                    uploaded.map(image => ({
                      ...image,
                      alt: prev.name.trim().slice(0, 200)
                    }))
                  )
                }));
              }}
              onUploadingChange={setUploadingImages}
            />
            <div className="pm-form-grid">
              <label>Ingredients (one per line)
                <textarea rows={3} value={form.ingredientsText}
                  onChange={e => change("ingredientsText", e.target.value)}/>
              </label>
              <label>Benefits (one per line)
                <textarea rows={3} value={form.benefitsText}
                  onChange={e => change("benefitsText", e.target.value)}/>
              </label>
            </div>

            <ProductSeoEditor
              form={form}
              change={change}
              products={products}
              editingId={editingId}
              disabled={saving}
            />
            {error && (
              <p
                className="pm-error"
                role="alert"
                aria-live="assertive"
              >
                {error}
              </p>
            )}

            {notice && (
              <p className="pm-success" role="status">
                {notice}
              </p>
            )}

            <div className="pm-form-actions">
              <button type="button" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button className="pm-primary" disabled={saving || uploadingImages} type="submit">
                {saving ? "Saving..." : editingId ? "Update Product" : "Save Product"}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="pm-panel pm-table-scroll">
        {loading ? <p>Loading products...</p> : (
          <table className="pm-table">
            <thead><tr>
              <th>Product</th><th>SKU</th><th>Price</th>
              <th>Stock</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {filteredProducts.map(p => (
                <tr key={p._id}>
                  <td><div className="pm-product">
                    {p.images?.[0]?.url
                      ? <img src={p.images[0].url} alt={p.name}/>
                      : <div className="pm-no-image">No image</div>}
                    <div><strong>{p.name}</strong><small>{p.brand || p.category}</small></div>
                  </div></td>
                  <td>{p.sku}</td>
                  <td>৳{Number(p.price).toLocaleString("en-BD")}</td>
                  <td>{p.stock}</td>
                  <td><span className="pm-status">{p.status}</span></td>
                  <td><div className="pm-row-actions">
                    <button title="Edit" onClick={() => startEdit(p)}>
                      <Pencil size={17}/>
                    </button>
                    <button
                      type="button"
                      className="ebd-admin-remove-btn"
                      title="Remove from Store (Archive)"
                      aria-label={`Remove ${p.name} from store`}
                      disabled={p.status === "archived"}
                      onClick={() => archive(p)}
                    >
                      <Archive size={17}/>
                      <span>Remove</span>
                    </button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && products.length === 0 && (
          <p className="pm-empty">No products yet. Add your first skincare product.</p>
        )}
      </div>
      <p className="pm-footnote">Showing up to 100 products. Pagination and direct image uploads will be added next.</p>
    </div>
  );
}
