import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown } from "lucide-react";
import ProductCard from "../product/ProductCard";
import "./newArrivals.css";

const MAX_PRODUCTS = 51;
const PAGE_SIZE = 12;

export function mixNewArrivals(products) {

  const seen = new Set();

  const latest = [...products]
    .filter(product => {

      const id = product.id;

      if (!id || seen.has(id)) return false;

      seen.add(id);

      return true;

    })
    .sort((a, b) =>
      (Date.parse(b.createdAt) || 0) -
      (Date.parse(a.createdAt) || 0)
    )
    .slice(0, MAX_PRODUCTS);

  const groups = new Map();

  for (const product of latest) {

    const category = String(
      product.category || "Other"
    ).trim().toLowerCase();

    if (!groups.has(category)) {
      groups.set(category, []);
    }

    groups.get(category).push(product);

  }

  const mixed = [];

  while (mixed.length < latest.length) {

    for (const group of groups.values()) {

      if (group.length) {
        mixed.push(group.shift());
      }

    }

  }

  return mixed;

}

export default function NewArrivals({ products = [] }) {

  const [visible, setVisible] = useState(PAGE_SIZE);

  const arrivals = useMemo(
    () => mixNewArrivals(products),
    [products]
  );

  if (!arrivals.length) return null;

  const displayed = arrivals.slice(0, visible);

  return (
    <section
      id="new-arrivals"
      className="ebd-new-arrivals"
      aria-labelledby="ebd-na-title"
    >

      <div className="container">

        <div className="ebd-na-header">

          <div>

            <span className="ebd-na-label">
              JUST IN
            </span>

            <h2 id="ebd-na-title">
              New Arrivals
            </h2>

            <p>
              Discover our latest collections
            </p>

          </div>

          <Link to="/shop" className="ebd-na-view-all">
            View All <ArrowRight size={16}/>
          </Link>

        </div>

        <div className="ebd-na-grid">

          {displayed.map(product => (
            <ProductCard
              key={product.id}
              product={product}
            />
          ))}

        </div>

        <div className="ebd-na-footer">

          <p>
            Showing {displayed.length} of {arrivals.length} products
          </p>

          <div
            className="ebd-na-progress"
            role="progressbar"
            aria-label="Products displayed"
            aria-valuemin={0}
            aria-valuemax={arrivals.length}
            aria-valuenow={displayed.length}
          >

            <span style={{
              width: `${
                displayed.length / arrivals.length * 100
              }%`
            }}/>

          </div>

          {visible < arrivals.length ? (

            <button
              type="button"
              className="ebd-na-load-more"
              onClick={() => setVisible(
                current => Math.min(
                  current + PAGE_SIZE,
                  MAX_PRODUCTS
                )
              )}
            >

              Load More Products
              <ChevronDown size={17}/>

            </button>

          ) : (

            <Link
              to="/shop"
              className="ebd-na-load-more"
            >

              Explore All Products
              <ArrowRight size={17}/>

            </Link>

          )}

        </div>

      </div>

    </section>
  );

}
