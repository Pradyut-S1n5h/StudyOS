INSERT OR IGNORE INTO curriculum_boards (id, countryCode, name, educationSystem, sourceUrl, createdAt, updatedAt) VALUES
  ('board-cbse-in', 'IN', 'CBSE / NCERT', 'national_board', 'https://cbseacademic.nic.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-cisce-in', 'IN', 'ICSE / CISCE', 'national_board', 'https://cisce.org/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-state-in', 'IN', 'State Boards', 'state_board', 'https://www.education.gov.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-jee-in', 'IN', 'JEE', 'entrance_examination', 'https://jeemain.nta.nic.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-neet-in', 'IN', 'NEET', 'entrance_examination', 'https://neet.nta.nic.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-cuet-in', 'IN', 'CUET', 'entrance_examination', 'https://cuet.nta.nic.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-olympiads-in', 'IN', 'Olympiads', 'competition', 'https://olympiads.hbcse.tifr.res.in/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-ib-global', 'ZZ', 'International Baccalaureate', 'international', 'https://ibo.org/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-cambridge-global', 'ZZ', 'Cambridge International', 'international', 'https://www.cambridgeinternational.org/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-edexcel-global', 'ZZ', 'Pearson Edexcel', 'international', 'https://qualifications.pearson.com/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-gcse-gb', 'GB', 'GCSE', 'national_qualification', 'https://www.gov.uk/national-curriculum', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-american-us', 'US', 'American Curriculum', 'national_standards', 'https://www.thecorestandards.org/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-british-gb', 'GB', 'British National Curriculum', 'national_curriculum', 'https://www.gov.uk/national-curriculum', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-australia-au', 'AU', 'Australian Curriculum', 'national_curriculum', 'https://v9.australiancurriculum.edu.au/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('board-canada-ca', 'CA', 'Canadian Provincial Curricula', 'provincial_curriculum', 'https://www.cmec.ca/299/Education-in-Canada-An-Overview/index.html', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO curricula (id, boardId, name, academicStructure, sourceUrl, createdAt, updatedAt)
SELECT 'curriculum-' || id, id, name, structure, sourceUrl, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'
FROM (
  SELECT id, 'General school curriculum' AS name, 'Grades 1-12; official subject and grade mapping pending' AS structure, sourceUrl FROM curriculum_boards WHERE id = 'board-cbse-in'
  UNION ALL SELECT id, 'ICSE and ISC', 'Primary, middle, ICSE and ISC stages; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cisce-in'
  UNION ALL SELECT id, 'State or union-territory curriculum', 'Select a state board and academic year with an administrator-maintained source', sourceUrl FROM curriculum_boards WHERE id = 'board-state-in'
  UNION ALL SELECT id, 'JEE examination preparation', 'Entrance examination; official subject and topic mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-jee-in'
  UNION ALL SELECT id, 'NEET examination preparation', 'Entrance examination; official subject and topic mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-neet-in'
  UNION ALL SELECT id, 'CUET examination preparation', 'Entrance examination; official subject and topic mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cuet-in'
  UNION ALL SELECT id, 'Olympiad preparation', 'Competition-specific; choose an organizer and official syllabus before topic mapping', sourceUrl FROM curriculum_boards WHERE id = 'board-olympiads-in'
  UNION ALL SELECT id, 'IB Primary Years Programme (PYP)', 'Primary years; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-ib-global'
  UNION ALL SELECT id, 'IB Middle Years Programme (MYP)', 'Middle years; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-ib-global'
  UNION ALL SELECT id, 'IB Diploma Programme (DP)', 'Diploma programme; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-ib-global'
  UNION ALL SELECT id, 'Cambridge Primary', 'Primary; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cambridge-global'
  UNION ALL SELECT id, 'Cambridge Lower Secondary', 'Lower secondary; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cambridge-global'
  UNION ALL SELECT id, 'Cambridge IGCSE', 'IGCSE; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cambridge-global'
  UNION ALL SELECT id, 'Cambridge International AS & A Level', 'AS and A Level; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-cambridge-global'
  UNION ALL SELECT id, 'Pearson Edexcel International GCSE', 'International GCSE; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-edexcel-global'
  UNION ALL SELECT id, 'Pearson Edexcel International AS & A Level', 'AS and A Level; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-edexcel-global'
  UNION ALL SELECT id, 'GCSE (qualification catalogue)', 'Qualification and awarding body vary; official specification mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-gcse-gb'
  UNION ALL SELECT id, 'Common Core State Standards', 'United States K-12 standards; jurisdiction-specific implementation varies', sourceUrl FROM curriculum_boards WHERE id = 'board-american-us'
  UNION ALL SELECT id, 'Advanced Placement (AP)', 'Course-specific College Board frameworks; official subject and topic mapping pending', 'https://apcentral.collegeboard.org/' FROM curriculum_boards WHERE id = 'board-american-us'
  UNION ALL SELECT id, 'England National Curriculum', 'Key stages; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-british-gb'
  UNION ALL SELECT id, 'Australian Curriculum v9.0', 'Foundation to Year 10; official subject and grade mapping pending', sourceUrl FROM curriculum_boards WHERE id = 'board-australia-au'
  UNION ALL SELECT id, 'Provincial or territorial curriculum', 'Province-specific; select a jurisdiction and confirm an official source before mapping', sourceUrl FROM curriculum_boards WHERE id = 'board-canada-ca'
);

INSERT OR IGNORE INTO curriculum_versions (id, curriculumId, version, academicYear, sourceUrl, completeness, createdAt)
SELECT 'version-' || id, id, 'catalogue-v1', '2026-27', sourceUrl, 'metadata_only', '2026-01-01T00:00:00.000Z'
FROM curricula;
