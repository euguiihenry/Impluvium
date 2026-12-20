import { Card, Separator } from '@heroui/react';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { ImpluviumLogo } from './ImpluviumLogo';

interface LegalPageProps {
  kind: 'privacy' | 'terms';
}

export function LegalPage({ kind }: LegalPageProps) {
  const isPrivacy = kind === 'privacy';

  return (
    <div className="min-h-dvh bg-background text-foreground px-4 py-8 sm:px-6">
      <Card className="mx-auto max-w-2xl rounded-xl bg-surface p-5 sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5">
          <div className="flex items-center gap-3">
            <ImpluviumLogo size={32} />
            <div>
              <h1 className="text-base font-bold text-foreground">Impluvium</h1>
              <p className="text-xs text-muted">
                Organização pessoal, agenda, finanças e diário de humor
              </p>
            </div>
          </div>
          <a
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-secondary px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-tertiary"
          >
            <ArrowLeft size={14} />
            <span>Voltar ao app</span>
          </a>
        </header>

        <Separator />

        <div className="space-y-2 pt-5 pb-4">
          <div className="flex items-center gap-2 text-accent">
            {isPrivacy ? <ShieldCheck size={22} /> : <FileText size={22} />}
            <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {isPrivacy ? 'Política de Privacidade' : 'Termos de Serviço'}
            </h2>
          </div>
          <p className="text-xs text-muted">Última atualização: 14 de dezembro de 2026</p>
        </div>

        {isPrivacy ? (
          <div className="space-y-5 text-sm leading-relaxed text-foreground/90">
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">1. Sobre o Impluvium</h3>
              <p>
                O <strong>Impluvium</strong> é uma plataforma pessoal de produtividade e bem-estar
                que reúne gerenciamento de tarefas, agenda integrada ao Google Calendar, finanças
                pessoais, notas rápidas, alarmes e diário de humor.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                2. Dados coletados e APIs do Google
              </h3>
              <p>
                Quando você conecta sua conta Google ao Impluvium, solicitamos apenas as
                permissões necessárias para os recursos que você escolhe utilizar:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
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
                  <strong>
                    Google People / Contatos (<code>contacts.readonly</code>,{' '}
                    <code>contacts.other.readonly</code>):
                  </strong>{' '}
                  usado exclusivamente para sugerir destinatários e participantes ao criar eventos ou
                  enviar relatórios de humor por e-mail.
                </li>
                <li>
                  <strong>Google Drive (<code>drive.file</code>):</strong> usado apenas para criar e
                  atualizar os documentos da sua pasta <em>Impluvium - Diário de Humor</em> criados
                  pelo próprio aplicativo. O Impluvium não acessa outros arquivos do seu Drive.
                </li>
                <li>
                  <strong>Gmail (<code>gmail.send</code> e <code>gmail.modify</code>):</strong> usado
                  para exibir, organizar (ler, arquivar, marcar como lido/spam/lixeira) e enviar
                  e-mails diretamente da sua conta no módulo E-mail, além do envio opcional de
                  relatórios em PDF do Diário de Humor para os destinatários configurados por você.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                3. Uso Limitado de Dados do Google (Limited Use)
              </h3>
              <p>
                O uso e a transferência pelo Impluvium para qualquer outro aplicativo de informações
                recebidas das APIs do Google seguem integralmente a{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline"
                >
                  Google API Services User Data Policy
                </a>
                , incluindo os requisitos de <strong>Limited Use</strong>. Seus dados do Google não
                são vendidos, compartilhados com terceiros para publicidade nem utilizados para
                treinamento de modelos de inteligência artificial.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                4. Armazenamento, Drive appDataFolder, segurança e revogação
              </h3>
              <p>
                Seus dados do aplicativo (notas, filtros, categorias, alarmes, preferências, humor e
                conexões) são salvos na pasta oculta privada (<code>appDataFolder</code>) do seu
                próprio Google Drive — apenas o Impluvium tem acesso e ela não aparece entre seus
                arquivos comuns. Suas tarefas do Ratio ficam nessa pasta oculta do Drive e são espelhadas no calendário &apos;RA - Ratio&apos; do seu Google Calendar. O
                servidor (Supabase/Vercel) armazena apenas sua autenticação, lista de acesso Beta e
                tokens OAuth criptografados para renovação silenciosa do acesso Google. Você pode
                exportar ou apagar seus dados ocultos em <em>Configurações → Sincronização</em>,
                diretamente em Google Drive → Configurações → Gerenciar apps →{' '}
                <em>Excluir dados ocultos do app</em>, ou revogar o acesso em{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline"
                >
                  myaccount.google.com/permissions
                </a>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">5. Contato</h3>
              <p>
                Para dúvidas sobre privacidade ou solicitação de exclusão de dados, entre em contato
                pelo e-mail de suporte exibido na tela de consentimento OAuth do Google.
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-5 text-sm leading-relaxed text-foreground/90">
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">1. Aceitação dos Termos</h3>
              <p>
                Ao acessar e utilizar o <strong>Impluvium</strong>, você concorda com estes Termos
                de Serviço e com a nossa{' '}
                <a href="/privacidade" className="text-accent underline">
                  Política de Privacidade
                </a>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">2. Descrição do Serviço</h3>
              <p>
                O Impluvium oferece ferramentas pessoais de organização (priorização de tarefas,
                calendário integrado, finanças, notas, alarmes e diário de humor). As integrações
                com serviços externos (como Google Calendar, Google Drive, Gmail e Google People)
                dependem da sua autorização explícita via OAuth 2.0.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                3. Responsabilidades do Usuário
              </h3>
              <p>
                Você é responsável pelas informações registradas no aplicativo e pelos destinatários
                configurados para receber seus relatórios por e-mail. Você pode revogar as
                permissões concedidas a qualquer momento.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                4. Disponibilidade e Alterações
              </h3>
              <p>
                O serviço é fornecido &quot;como está&quot;, podendo receber melhorias e atualizações
                contínuas para segurança e estabilidade.
              </p>
            </section>
          </div>
        )}

        <Separator className="my-6" />

        <footer className="flex flex-wrap items-center justify-center gap-3 text-xs text-muted">
          <a href="/privacidade" className="hover:text-foreground">
            Política de Privacidade
          </a>
          <span aria-hidden="true">·</span>
          <a href="/termos" className="hover:text-foreground">
            Termos de Serviço
          </a>
          <span aria-hidden="true">·</span>
          <a href="/" className="hover:text-foreground">
            Entrar no Impluvium
          </a>
        </footer>
      </Card>
    </div>
  );
}
