import DirectorJournalTable from "./DirectorJournalTable";
import DirectorBooksTable from "./DirectorBooksTable";
import DirectorICTTable from "./DirectorICTTable";
import DirectorResearchGuidance from "./DirectorResearchGuidance";
import DirectorInternalProjects from "./DirectorInternalProjects";
import DirectorPatents from "./DirectorPatents";
import DirectorAwards from "./DirectorAwards";
import DirectorConferences from "./DirectorConferences";
import DirectorResearchProposals from "./DirectorResearchProposals";
import DirectorProductDevelopment from "./DirectorProductDevelopment";
import DirectorFDP from "./DirectorFDP";
import ResearchVerificationPanel from "../common/ResearchVerificationPanel";

export default function DirectorPartB({ ctx }) {
 const facEmail = ctx?.faculty?.email || ctx?.faculty?.faculty_email || ctx?.faculty?.info?.email || "";
 const ay = ctx?.faculty?.academicYear || ctx?.faculty?.academic_year || ctx?.faculty?.info?.ay || "";
 return (
<div className="review-part-stack">
 {/* - PART B - */}
<div className="review-part-stack__title">PART B - Research & Innovation</div>
<ResearchVerificationPanel facultyEmail={facEmail} academicYear={ay} />
<DirectorJournalTable ctx={ctx} />
<DirectorBooksTable ctx={ctx} />
<DirectorPatents ctx={ctx} />
<DirectorInternalProjects ctx={ctx} />
<DirectorResearchGuidance ctx={ctx} />
<DirectorResearchProposals ctx={ctx} />
<DirectorConferences ctx={ctx} />
<DirectorFDP ctx={ctx} />
<DirectorAwards ctx={ctx} />
<DirectorProductDevelopment ctx={ctx} />
<DirectorICTTable ctx={ctx} />
</div>
 );
}

