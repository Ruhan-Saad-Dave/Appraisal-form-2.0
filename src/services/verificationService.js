import { apiClient } from "./api";

export async function getFacultyVerifications(facultyEmail, academicYear) {
  const { data } = await apiClient.get("/verification/faculty", {
    params: {
      faculty_email: facultyEmail,
      academic_year: academicYear,
    },
  });
  return data;
}

export async function runResearchVerification({
  facultyEmail,
  academicYear,
  entryType = null,
  entryKey = null,
  verifyAll = false,
}) {
  const { data } = await apiClient.post(
    "/verification/run",
    {
      faculty_email: facultyEmail,
      academic_year: academicYear,
      entry_type: entryType,
      entry_key: entryKey,
      verify_all: Boolean(verifyAll),
    },
    { timeout: 60000 },
  );
  return data;
}

export async function flagResearchDocument({
  facultyEmail,
  academicYear,
  entryType,
  entryKey,
  flagReason,
  flagNote = "",
}) {
  const { data } = await apiClient.post("/verification/flag", {
    faculty_email: facultyEmail,
    academic_year: academicYear,
    entry_type: entryType,
    entry_key: entryKey,
    flag_reason: flagReason,
    flag_note: flagNote,
  });
  return data;
}

export async function unflagResearchDocument({
  facultyEmail,
  academicYear,
  entryType,
  entryKey,
  resolutionNote = "",
}) {
  const { data } = await apiClient.post("/verification/unflag", {
    faculty_email: facultyEmail,
    academic_year: academicYear,
    entry_type: entryType,
    entry_key: entryKey,
    resolution_note: resolutionNote,
  });
  return data;
}
