UPDATE plan_catalog
SET limitsJson = '{"curriculumSelections":5,"aiGenerationsPerMonth":300}',
    updatedAt = '2026-06-01T00:00:00.000Z'
WHERE id = 'student-premium';
