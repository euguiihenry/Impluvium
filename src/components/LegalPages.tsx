import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react';
import { ImpluviumLogo } from './ImpluviumLogo';

interface LegalPageProps {
  kind: 'privacy' | 'terms';
}

export function LegalPage({ kind }: LegalPageProps) {
  const isPrivacy = kind === 'privacy';

  return (
    <div className="legal-shell">
      <div className="legal-card">
        <header className="legal-header">
          <div className="legal-brand">
            <ImpluviumLogo size={32} />
            <div>
              <h1>Impluvium</h1>
              <span>Organização pessoal, agenda, finanças e diário de humor</span>
            </div>
          </div>
          <a href="/" className="btn btn-sm">
            <ArrowLeft size={14} />
            <span>Voltar ao app</span>
          </a>
        </header>

        <div className="legal-title-row">
          {isPrivacy ? <ShieldCheck size={22} /> : <FileText size={22} />}
          <h2>{isPrivacy ? 'Política de Privacidade' : 'Termos de Serviço'}</h2>
        </div>
        <p className="legal-updated">Última atualização: 14 de dezembro de 2026</p>

        {isPrivacy ? (
          <div className="legal-content">
            <section>
              <h3>1. Sobre o Impluvium</h3>
              <p>
                O <strong>Impluvium</strong> é uma plataforma pessoal de produtividade e bem-estar
                que reúne gerenciamento de tarefas, agenda integrada ao Google Calendar, finanças
                pessoais, notas rápidas, alarmes e diário de humor.
              </p>
            </section>

            <section>
              <h3>2. Dados coletados e APIs do Google</h3>
              <p>
                Quando você conecta sua conta Google ao Impluvium, solicitamos apenas as
                permissões necessárias para os recursos que você escolhe utilizar:
              </p>
              <ul>
                <li>
                  <strong>Identificação básica (nome, e-mail e foto de perfil):</strong> usada para
                  autenticar sua sessão e exibir sua conta conectada na interface.
                </li>
                <li>
                  <strong>Google Calendar (<code>calendar</code>):</strong> usado para listar seus
                  calendários, exibir sua agenda, criar, editar, excluir eventos e gerar links do
                  Google Meet diretamente a partir do app.
                </li>
                <li>
                  <strong>Google People / Contatos (<code>contacts.readonly</code>,{' '}
                  <code>contacts.other.readonly</code>):</strong> usado exclusivamente para sugerir
                  destinatários e participantes ao criar eventos ou enviar relatórios de humor por
                  e-mail.
                </li>
                <li>
                  <strong>Google Drive (<code>drive.file</code>):</strong> usado apenas para criar e
                  atualizar os documentos da sua pasta <em>Impluvium - Diário de Humor</em> criados
                  pelo próprio aplicativo. O Impluvium não acessa outros arquivos do seu Drive.
                </li>
                <li>
                  <strong>Gmail (<code>gmail.send</code>):</strong> usado exclusivamente para enviar
                  os relatórios em PDF do Diário de Humor para os destinatários configurados e
                  autorizados por você.
                </li>
              </ul>
            </section>

            <section>
              <h3>3. Uso Limitado de Dados do Google (Limited Use)</h3>
              <p>
                O uso e a transferência pelo Impluvium para qualquer outro aplicativo de informações
                recebidas das APIs do Google seguem integralmente a{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google API Services User Data Policy
                </a>
                , incluindo os requisitos de <strong>Limited Use</strong>. Seus dados do Google não
                são vendidos, compartilhados com terceiros para publicidade nem utilizados para
                treinamento de modelos de inteligência artificial.
              </p>
            </section>

            <section>
              <h3>4. Armazenamento, segurança e revogação</h3>
              <p>
                As preferências e tokens de integração necessários para manter sua sincronização são
                armazenados com criptografia em trânsito (HTTPS) e controle de acesso por usuário no
                Supabase. Você pode desconectar sua conta a qualquer momento dentro do Impluvium ou
                revogar o acesso diretamente em{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                >
                  myaccount.google.com/permissions
                </a>
                .
              </p>
            </section>

            <section>
              <h3>5. Contato</h3>
              <p>
                Para dúvidas sobre privacidade ou solicitação de exclusão de dados, entre em contato
                pelo e-mail de suporte exibido na tela de consentimento OAuth do Google.
              </p>
            </section>
          </div>
        ) : (
          <div className="legal-content">
            <section>
              <h3>1. Aceitação dos Termos</h3>
              <p>
                Ao acessar e utilizar o <strong>Impluvium</strong>, você concorda com estes Termos
                de Serviço e com a nossa <a href="/privacidade">Política de Privacidade</a>.
              </p>
            </section>

            <section>
              <h3>2. Descrição do Serviço</h3>
              <p>
                O Impluvium oferece ferramentas pessoais de organização (priorização de tarefas,
                calendário integrado, finanças, notas, alarmes e diário de humor). As integrações
                com serviços externos (como Google Calendar, Google Drive, Gmail e Google People)
                dependem da sua autorização explícita via OAuth 2.0.
              </p>
            </section>

            <section>
              <h3>3. Responsabilidades do Usuário</h3>
              <p>
                Você é responsável pelas informações registradas no aplicativo e pelos destinatários
                configurados para receber seus relatórios por e-mail. Você pode revogar as
                permissões concedidas a qualquer momento.
              </p>
            </section>

            <section>
              <h3>4. Disponibilidade e Alterações</h3>
              <p>
                O serviço é fornecido &quot;como está&quot;, podendo receber melhorias e atualizações
                contínuas para segurança e estabilidade.
              </p>
            </section>
          </div>
        )}

        <footer className="legal-footer">
          <a href="/privacidade">Política de Privacidade</a>
          <span>·</span>
          <a href="/termos">Termos de Serviço</a>
          <span>·</span>
          <a href="/">Entrar no Impluvium</a>
        </footer>
      </div>
    </div>
  );
}
