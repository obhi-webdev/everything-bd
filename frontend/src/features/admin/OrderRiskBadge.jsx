import "./orderRiskBadge.css";

export default function OrderRiskBadge({ fraud }) {

  const assessed = Number(fraud?.version) > 0;

  const level = assessed
    ? fraud.level || "unassessed"
    : "unassessed";

  const labels = {
    unassessed: "Unassessed",
    low: "Low Risk",
    medium: "Medium Risk",
    high: "High Risk",
    critical: "Critical Risk"
  };

  return (
    <span className="ebd-risk-badge-wrap">

      <span className={
        `ebd-risk-badge ebd-risk-${level}`
      }>

        {labels[level] || "Unassessed"}

        {assessed && (
          <strong>
            {Number(fraud.score ?? 0)}/100
          </strong>
        )}

      </span>

      {fraud?.requiresReview &&
        fraud.reviewStatus === "pending" && (
          <small className="ebd-risk-review">
            Review required
          </small>
        )}

      {fraud?.reviewStatus === "approved" && (
        <small className="ebd-risk-approved">
          Review approved
        </small>
      )}

      {fraud?.reviewStatus === "rejected" && (
        <small className="ebd-risk-warning">
          Review rejected
        </small>
      )}

    </span>
  );

}
