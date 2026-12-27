// Invented people and papers for trying the panel without API keys.
const paper = (id, title, topic, abstract, fit) => ({ id, title, topic, abstract, fit, year: 2026, doi: '', pdfUrl: '', pageUrl: '' });

export const SAMPLE = {
  sample: true,
  professors: [
    {
      id: 'sample-1', name: 'Sample Professor One', university: 'Example University (invented)', country: 'CA', fit: 72, hIndex: 30, worksCount: 120,
      funders: ['Example Research Council'], profileUrl: '',
      papers: [paper('s1', 'Invented paper: dense RGB-D fusion for indoor mapping', '3D reconstruction', 'RGB-D depth fusion, pose estimation and surface mapping of indoor scenes.', 72)],
    },
    {
      id: 'sample-2', name: 'Sample Professor Two', university: 'Placeholder Institute (invented)', country: 'GB', fit: 38, hIndex: 22, worksCount: 85,
      funders: [], profileUrl: '',
      papers: [paper('s2', 'Invented paper: industrial network security with machine learning', 'Network security', 'Classification of attacks in industrial IoT network security.', 38)],
    },
  ],
};
