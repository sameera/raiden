import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { IssueSheetProvider } from "./issuesheet.tsx";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { Account } from "./account.tsx";
import { childStore } from "./childmoves.ts";
import { leaveMoves, moveKey } from "./moves.ts";
import { useSignIn, watchPerson, type SignInController } from "./signin.ts";
import { Banner } from "./banner.tsx";
import { RepoMenu } from "./repomenu.tsx";
import { AccountMenu } from "./accountmenu.tsx";
import { GroomingPage } from "./grooming.tsx";
import type { BandFilters } from "./bands.tsx";
import { PlaceholderPage } from "./pages.tsx";
import { TimelinePage } from "./timeline.tsx";
import { FeaturesPage } from "./features.tsx";
import { ActiveSprintPage } from "./activesprint.tsx";
import { AllProjectsPage } from "./allprojectspage.tsx";
import { AllProjectsSprintPage } from "./allprojectssprint.tsx";
import { RepoSettings } from "./reposettings.tsx";
import { CacheSettings } from "./cachesettings.tsx";
import { RepoContext, useAllProjects, useRepo, useRepoStore, type RepoStore } from "./repo.tsx";
import { useRepoList } from "./repolist.ts";
import { pickerRepos, useExcludedProjects } from "./pickerprojects.ts";
import { PickerSettings } from "./pickersettings.tsx";
import { pickAllProjects, pickRepository, REMEMBERED, useRemembered } from "./remember.ts";
import type { PreferenceStore } from "./mount.tsx";
import { dropPerson } from "./groomingcache.ts";
import type { SavedCopyStore } from "./savedcopy.ts";
import { useNarrow } from "./viewport.ts";
import { MobileNavigation, Sidebar, type PageId } from "./sidebar.tsx";
import { ChoiceContext, Eyebrow, useProjectChoice } from "./eyebrow.tsx";

export interface AppProps {
    initialPage?: PageId;
    // The repository context. The host writes it; every page reads it (D1).
    repo: RepoStore;
    sidebarCollapsed?: boolean;
    onSidebarCollapsed?: (value: boolean) => void;
    backlogWidth?: number;
    onBacklogWidth?: (value: number) => void;
    sheetWidth?: number;
    onSheetWidth?: (value: number) => void;
    issueWidth?: number;
    onIssueWidth?: (value: number) => void;
    bandFilters?: BandFilters;
    onBandFilters?: (value: BandFilters) => void;
    // When set, the shell draws the banner above the sidebar and the page. The extension never sets it.
    banner?: { icon: string };
    signInLogo?: string;
    // The Raiden R icon the indicator shows. The host supplies it, so this library imports nothing from an app.
    projectIcon?: string;
    signIn?: SignInController;
    gateway?: GitHubGateway;
    prefs?: PreferenceStore;
    saved?: SavedCopyStore;
}

// The current page is in-memory state: switching never touches the address, and a reload
// opens Active Sprint by default.
function Shell({
    initialPage = "active",
    sidebarCollapsed = false,
    onSidebarCollapsed,
    backlogWidth: initialWidth,
    onBacklogWidth,
    sheetWidth: initialSheetWidth,
    onSheetWidth,
    issueWidth: initialIssueWidth,
    onIssueWidth,
    bandFilters: initialFilters,
    onBandFilters,
    banner,
    signInLogo,
    projectIcon,
    signIn,
    gateway,
    prefs,
    saved,
}: Omit<AppProps, "repo">): VNode {
    const [backlogWidth, setBacklogWidth] = useState<number | undefined>(initialWidth);
    const [sheetWidth, setSheetWidth] = useState<number | undefined>(initialSheetWidth);
    const [issueWidth, setIssueWidth] = useState<number | undefined>(initialIssueWidth);
    const [bandFilters, setBandFilters] = useState<BandFilters | undefined>(initialFilters);
    const narrow = useNarrow();
    const [collapsed, setCollapsed] = useState<boolean>(sidebarCollapsed);
    const [alertSlot, setAlertSlot] = useState<HTMLDivElement | null>(null);
    const [page, setPage] = useState<PageId>(initialPage);
    // The one banner menu open, if any: opening one closes the other (G16).
    const [menu, setMenu] = useState<"repo" | "account" | null>(null);
    const current = useRepo();
    const allProjects: boolean = useAllProjects();
    const repoStore = useRepoStore();
    const auth = useSignIn(signIn);
    // Signing out drops what Grooming remembers of that person.
    const lastLogin = useRef<string | undefined>(auth?.login ?? undefined);
    useEffect(() => {
        const was: string | undefined = lastLogin.current;
        lastLogin.current = auth?.login ?? undefined;
        if (was !== undefined && was !== auth?.login) {
            dropPerson(was);
        }
    }, [auth?.login]);
    const protectedGateway = useMemo<GitHubGateway | undefined>(() => {
        if (!gateway || !signIn) {
            return gateway;
        }
        return {
            async request(request) {
                if (!signIn.get().login) {
                    return { ok: false, kind: "sign-in-needed" };
                }
                const result = await gateway.request(request);
                if (!result.ok && result.kind === "sign-in-needed") {
                    signIn.check();
                }
                return result;
            },
        };
    }, [gateway, signIn]);
    // Only a host with a banner lets the person pick a repository, and only while signed in (G5, G6).
    const pickable: boolean = banner !== undefined;
    // Picking All Projects keeps Active Sprint or Grooming open and opens Grooming from any other
    // page, as restoring the remembered choice does (epic #458, D8).
    useEffect(() => {
        if (allProjects) {
            setPage((now: PageId) => (now === "active" || now === "grooming" ? now : "grooming"));
        }
    }, [allProjects]);
    useRemembered(pickable, auth?.login, prefs, repoStore);
    // Read before the list, so the picker never shows a project the person left out.
    const exclusions = useExcludedProjects(pickable ? auth?.login : undefined, prefs);
    const list = useRepoList(pickable ? protectedGateway : undefined, auth?.login, (fresh) => {
        // A complete list without the current repository means the person lost it (D7).
        const now = repoStore?.get();
        if (now && !fresh.some((r) => r.owner === now.owner && r.name === now.name)) {
            repoStore?.set(null);
            void prefs?.set(REMEMBERED, null);
        }
    }, prefs);
    // The live backlog reads GitHub as the signed-in person, through the shell's gateway (G1).
    const live = useMemo(
        () => (protectedGateway && signIn && auth?.login ? { gateway: protectedGateway, login: auth.login, prefs, saved, watchPerson: () => watchPerson(signIn) } : undefined),
        [protectedGateway, signIn, auth?.login, prefs, saved],
    );
    // A repository switch lets go of the moves shown for the last one, on whichever page it is made (epic #373, D10).
    useEffect(() => {
        if (live) {
            leaveMoves(childStore(live), moveKey(live.login, current));
        }
    }, [live, current?.owner, current?.name]);
    // Each page opening asks the server whether the repository is on a Raiden Project (D8).
    const choice = useProjectChoice(auth?.login ? protectedGateway : undefined, auth?.login ?? undefined, current, page, projectIcon ?? banner?.icon);
    const account = signIn && auth ? <Account signIn={signIn} state={auth} showUser={!banner} /> : undefined;
    if (signIn && !auth?.login) {
        return (
            <main class="rd-sign-in">
                {signInLogo && <img class="rd-sign-in__logo" src={signInLogo} alt="" width={112} height={112} />}
                <h1>Sign in to Raiden</h1>
                {account}
            </main>
        );
    }

    const navigation = narrow ? <MobileNavigation current={page} onSelect={setPage} account={account} /> : undefined;
    const layout: VNode = (
        <div class={banner ? "rd-app rd-app--framed" : "rd-app"}>
            {narrow ? (!banner && navigation) : (
                <Sidebar
                    current={page}
                    onSelect={setPage}
                    account={account}
                    collapsed={collapsed}
                    onToggle={() => {
                        setCollapsed(!collapsed);
                        onSidebarCollapsed?.(!collapsed);
                    }}
                />
            )}
            <main class="rd-main">
                {page === "settings" && !banner && signIn?.signOut && auth?.login ? (
                    <section class="rd-page" aria-labelledby="rd-page-settings">
                        <Eyebrow name="Settings" />
                        <h1 class="rd-text-view-title" id="rd-page-settings">Settings</h1>
                        {current && protectedGateway && <RepoSettings gateway={protectedGateway} login={auth.login} repo={current} />}
                        <CacheSettings gateway={protectedGateway} login={auth.login} repo={current ?? undefined} />
                        <p id="rd-settings-sign-out">You’ll stay signed in to GitHub.</p>
                        <button
                            type="button"
                            class="rd-btn rd-btn--danger"
                            aria-describedby="rd-settings-sign-out"
                            disabled={auth.busy}
                            onClick={signIn.signOut}
                        >
                            Sign Out from Raiden
                        </button>
                    </section>
                ) : page === "settings" && banner && auth?.login ? (
                    // The project list needs no current repository; the sections below it do.
                    <section class="rd-page" aria-labelledby="rd-page-settings">
                        <Eyebrow name="Settings" />
                        <h1 class="rd-text-view-title" id="rd-page-settings">Settings</h1>
                        <PickerSettings repos={list.repos} loading={list.loading} excluded={exclusions.excluded} onShow={exclusions.show} />
                        {current && live ? (
                            <>
                                <RepoSettings gateway={live.gateway} login={live.login} repo={current} />
                                <CacheSettings gateway={live.gateway} login={live.login} repo={current} />
                            </>
                        ) : (
                            <PickPrompt />
                        )}
                    </section>
                ) : allProjects && page === "grooming" ? (
                    <AllProjectsPage watchPerson={live?.watchPerson} gateway={protectedGateway} login={auth?.login ?? undefined} reachable={list.repos} complete={list.complete} bandFilters={bandFilters} onBandFilters={(value: BandFilters) => {
                        setBandFilters(value);
                        onBandFilters?.(value);
                    }} sheetWidth={sheetWidth} onSheetWidth={(value: number, final: boolean) => {
                        setSheetWidth(value);
                        if (final) {
                            onSheetWidth?.(value);
                        }
                    }} />
                ) : allProjects && page === "active" ? (
                    <AllProjectsSprintPage gateway={protectedGateway} login={auth?.login ?? undefined} reachable={list.repos} complete={list.complete} />
                ) : !current ? (
                    <PickPrompt />
                ) : page === "settings" && live ? (
                    <section class="rd-page" aria-labelledby="rd-page-settings">
                        <Eyebrow name="Settings" />
                        <h1 class="rd-text-view-title" id="rd-page-settings">Settings</h1>
                        <RepoSettings gateway={live.gateway} login={live.login} repo={current} />
                        <CacheSettings gateway={live.gateway} login={live.login} repo={current} />
                    </section>
                ) : page === "grooming" ? (
                    <GroomingPage
                        live={live}
                        alertSlot={alertSlot}
                        backlogWidth={backlogWidth}
                        sheetWidth={sheetWidth}
                        onBacklogWidth={(value: number, final: boolean) => {
                            setBacklogWidth(value);
                            if (final) {
                                onBacklogWidth?.(value);
                            }
                        }}
                        onSheetWidth={(value: number, final: boolean) => {
                            setSheetWidth(value);
                            if (final) {
                                onSheetWidth?.(value);
                            }
                        }}
                        bandFilters={bandFilters}
                        onBandFilters={(value: BandFilters) => {
                            setBandFilters(value);
                            onBandFilters?.(value);
                        }}
                    />
                ) : page === "active" && live ? (
                    <ActiveSprintPage live={live} />
                ) : page === "timeline" && live ? (
                    <TimelinePage live={live} onOpenGrooming={() => setPage("grooming")} />
                ) : page === "features" && live ? (
                    <FeaturesPage live={live} />
                ) : (
                    <PlaceholderPage page={page} />
                )}
            </main>
        </div>
    );
    const framed: VNode = banner ? (
        <div class="rd-frame">
            <div class="rd-frame__alerts" ref={setAlertSlot} />
            <Banner
                navigation={navigation}
                icon={banner.icon}
                picker={
                    auth?.login ? (
                        <RepoMenu
                            current={current}
                            allProjects={allProjects}
                            onPickAll={() => pickAllProjects(repoStore, prefs, auth.login!)}
                            repos={pickerRepos(list.repos, exclusions.excluded)}
                            loading={list.loading || exclusions.excluded === null}
                            excluding={exclusions.excluded !== null && pickerRepos(list.repos, exclusions.excluded).length < list.repos.length}
                            open={menu === "repo"}
                            onOpenChange={(o: boolean) => setMenu(o ? "repo" : null)}
                            onPick={(repo) => pickRepository(repoStore, prefs, auth.login!, repo)}
                        />
                    ) : undefined
                }
                account={
                    auth?.login ? (
                        <AccountMenu
                            login={auth.login}
                            onSignOut={signIn?.signOut}
                            open={menu === "account"}
                            onOpenChange={(o: boolean) => setMenu(o ? "account" : null)}
                        />
                    ) : undefined
                }
            />
            {layout}
        </div>
    ) : (
        layout
    );
    return (
        <GatewayContext.Provider value={protectedGateway}>
            <ChoiceContext.Provider value={choice}>
            <IssueSheetProvider
                person={auth?.login ?? undefined}
                watchPerson={signIn ? () => watchPerson(signIn) : undefined}
                recheckPerson={signIn?.recheck}
                width={issueWidth}
                onWidth={(value: number, final: boolean) => {
                    setIssueWidth(value);
                    if (final) {
                        onIssueWidth?.(value);
                    }
                }}
            >
                {framed}
            </IssueSheetProvider>
            </ChoiceContext.Provider>
        </GatewayContext.Provider>
    );
}

// What the main area shows while the current repository is "none" (D2). No page renders then.
function PickPrompt(): VNode {
    return (
        <p class="rd-pick-prompt" role="status">
            Pick a repository to see its work.
        </p>
    );
}

export function App(props: AppProps): VNode {
    const { repo, ...rest } = props;
    return (
        <RepoContext.Provider value={repo}>
            <Shell {...rest} />
        </RepoContext.Provider>
    );
}
