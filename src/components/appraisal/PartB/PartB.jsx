import JournalTable from "./JournalTable";
import BooksTable from "./BooksTable";
import ICTTable from "./ICTTable";
import ResearchGuidance from "./ResearchGuidance";
import InternalProjects from "./InternalProjects";
import Patents from "./Patents";
import Awards from "./Awards";
import Conferences from "./Conferences";
import ResearchProposals from "./ResearchProposals";
import ProductDevelopment from "./ProductDevelopment";
import FDP from "./FDP";
import ResearchVerificationPanel from "../common/ResearchVerificationPanel";

export default function PartB({ ctx }) {
 const facEmail = ctx?.faculty?.email || ctx?.faculty?.faculty_email || ctx?.faculty?.info?.email || "";
 const ay = ctx?.faculty?.academicYear || ctx?.faculty?.academic_year || ctx?.faculty?.info?.ay || "";
 return (
<div className="review-part-stack">
 {/* - PART B - */}
<div className="review-part-stack__title">PART B - Research & Innovation</div>
<ResearchVerificationPanel facultyEmail={facEmail} academicYear={ay} />
<JournalTable ctx={ctx} />
<BooksTable ctx={ctx} />
<Patents ctx={ctx} />
<InternalProjects ctx={ctx} />
<ResearchGuidance ctx={ctx} />
<ResearchProposals ctx={ctx} />
<Conferences ctx={ctx} />
<FDP ctx={ctx} />
<Awards ctx={ctx} />
<ProductDevelopment ctx={ctx} />
<ICTTable ctx={ctx} />
</div>
 );
}

