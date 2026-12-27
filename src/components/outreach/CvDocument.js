import { Document, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

const s = StyleSheet.create({
  page: { paddingVertical: 42, paddingHorizontal: 50, fontFamily: 'Times-Roman', fontSize: 10.5, lineHeight: 1.35, color: '#111' },
  name: { fontFamily: 'Times-Bold', fontSize: 20, textAlign: 'center', lineHeight: 1.2 },
  contact: { textAlign: 'center', fontSize: 9.5, marginTop: 4 },
  heading: { fontFamily: 'Times-Bold', fontSize: 12, borderBottomWidth: 0.7, borderBottomColor: '#111', marginTop: 13, marginBottom: 5 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  item: { marginBottom: 5 },
  bold: { fontFamily: 'Times-Bold' },
  italic: { fontFamily: 'Times-Italic' },
  small: { fontSize: 9, marginBottom: 4 },
  link: { color: '#111', textDecoration: 'none' },
});

const Section = ({ title, children }) => (
  <View>
    <Text style={s.heading} minPresenceAhead={40}>{title}</Text>
    {children}
  </View>
);

// `profile` is the output of tailorProfile().
const CvDocument = ({ profile }) => {
  const { links } = profile;
  return (
    <Document title={`${profile.name} - Academic CV`} author={profile.name}>
      <Page size="A4" style={s.page}>
        <Text style={s.name}>{profile.name}</Text>
        <Text style={s.contact}>
          {profile.email}
          {'  |  '}<Link style={s.link} src={links.portfolio}>jholok.vercel.app</Link>
          {'  |  '}<Link style={s.link} src={links.scholar}>Google Scholar</Link>
          {'  |  '}<Link style={s.link} src={links.github}>GitHub</Link>
          {'  |  '}<Link style={s.link} src={links.linkedin}>LinkedIn</Link>
        </Text>

        <Section title="Research Interests">
          <Text>{profile.researchInterests.map((r) => r.label).join('; ')}.</Text>
        </Section>

        <Section title="Publications">
          <Text style={[s.small, s.italic]}>{profile.publicationNameNote} My name is in bold.</Text>
          {profile.publications.map((p) => (
            <View key={p.id} style={s.item} wrap={false}>
              <Text>
                {p.authors.map((a, i) => (
                  <Text key={a} style={i === p.selfIndex ? s.bold : undefined}>{a}{i < p.authors.length - 1 ? ', ' : '. '}</Text>
                ))}
                {p.title}. {p.venue ? <Text style={s.italic}>{p.venue}, </Text> : null}{p.year}.
              </Text>
              {p.doi ? <Link style={s.link} src={`https://doi.org/${p.doi}`}>doi:{p.doi}</Link> : null}
            </View>
          ))}
        </Section>

        <Section title="Technical Skills">
          {profile.skills.map((g) => (
            <Text key={g.group}><Text style={s.bold}>{g.group}: </Text>{g.items.join(', ')}</Text>
          ))}
        </Section>

        <Section title="Professional Experience">
          {profile.experience.map((e) => (
            <View key={e.company} style={s.item} wrap={false}>
              <View style={s.row}>
                <Text><Text style={s.bold}>{e.title}</Text>, {e.company}{e.location ? `, ${e.location}` : ''}</Text>
                <Text>{e.dates}</Text>
              </View>
              <Text>{e.summary}</Text>
            </View>
          ))}
        </Section>

        <Section title="Education">
          {profile.education.map((e) => (
            <View key={e.degree} wrap={false}>
              <View style={s.row}>
                <Text><Text style={s.bold}>{e.degree}</Text>, {e.institution}</Text>
                <Text>{e.dates}</Text>
              </View>
              <Text>{e.detail}. {e.gpa}</Text>
            </View>
          ))}
        </Section>
      </Page>
    </Document>
  );
};

export default CvDocument;
